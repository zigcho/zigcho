const std = @import("std");
const postgres = @import("../postgres.zig");

pub fn listPostgres(self: anytype, allocator: std.mem.Allocator, needle: []const u8, mode: i8, status: u8, offset: u16, popular: bool) ![]u8 {
    const sql =
        \\SELECT coalesce(json_agg(page),'[]'::json)::text FROM (
        \\SELECT set_id AS id,min(artist) AS artist,min(title) AS title,min(creator) AS creator,
        \\ min(status) AS status,min(star_rating) AS low,max(star_rating) AS high,
        \\ count(*) AS diffs,max(total_length) AS duration,max(bpm) AS bpm,sum(plays) AS plays,
        \\ max(last_update) AS updated,count(*) over() AS total
        \\ FROM zigcho.beatmaps b WHERE status BETWEEN 2 AND 6 AND set_id>0
        \\ AND ($1::int=-1 OR mode=$1::int)
        \\ AND ($2::int=0 OR status=$2::int OR ($2::int=7 AND status=3 AND status_frozen))
        \\ AND ($3::text='' OR strpos(lower(artist||' '||title||' '||creator||' '||version||' '||tags),lower($3::text))>0 OR cast(set_id as text)=$3::text OR cast(id as text)=$3::text)
        \\ GROUP BY set_id ORDER BY CASE WHEN $4::int=1 THEN sum(plays) ELSE 0 END DESC,max(last_update) DESC,set_id DESC
        \\ LIMIT 50 OFFSET $5::int
        \\) page
    ;
    var mode_buf: [4]u8 = undefined;
    var status_buf: [4]u8 = undefined;
    var offset_buf: [6]u8 = undefined;
    var lease = self.pool.acquire();
    defer lease.release();
    var rows = try postgres.queryParams(self.allocator, lease.conn, sql, &.{
        try std.fmt.bufPrint(&mode_buf, "{d}", .{mode}),
        try std.fmt.bufPrint(&status_buf, "{d}", .{status}),
        needle,
        if (popular) "1" else "0",
        try std.fmt.bufPrint(&offset_buf, "{d}", .{offset}),
    });
    defer rows.deinit();
    return allocator.dupe(u8, rows.value(0, 0));
}

pub fn listSqlite(self: *@import("../storage.zig").Store, allocator: std.mem.Allocator, needle: []const u8, mode: i8, status: u8, offset: u16, popular: bool) ![]u8 {
    const c = @import("../storage.zig").c;
    const sql =
        \\SELECT json_group_array(json_object('id',id,'artist',artist,'title',title,'creator',creator,
        \\'status',status,'low',low,'high',high,'diffs',diffs,'duration',duration,'bpm',bpm,'plays',plays,'total',total)) FROM (
        \\SELECT set_id AS id,min(artist) AS artist,min(title) AS title,min(creator) AS creator,
        \\ min(status) AS status,min(star_rating) AS low,max(star_rating) AS high,
        \\ count(*) AS diffs,max(total_length) AS duration,max(bpm) AS bpm,sum(plays) AS plays,
        \\ max(last_update) AS updated,count(*) over() AS total
        \\ FROM beatmaps b WHERE status BETWEEN 2 AND 6 AND set_id>0
        \\ AND (?1=-1 OR mode=?1)
        \\ AND (?2=0 OR status=?2 OR (?2=7 AND status=3 AND status_frozen))
        \\ AND (?3='' OR instr(lower(artist||' '||title||' '||creator||' '||version||' '||tags),lower(?3))>0 OR cast(set_id as text)=?3 OR cast(id as text)=?3)
        \\ GROUP BY set_id ORDER BY CASE WHEN ?4=1 THEN sum(plays) ELSE 0 END DESC,max(last_update) DESC,set_id DESC
        \\ LIMIT 50 OFFSET ?5
        \\) page
    ;
    self.mutex.lockUncancelable(self.io);
    defer self.mutex.unlock(self.io);
    var stmt: ?*c.sqlite3_stmt = null;
    if (c.sqlite3_prepare_v2(self.db, sql, -1, &stmt, null) != c.SQLITE_OK) return error.DatabaseQueryFailed;
    defer _ = c.sqlite3_finalize(stmt);
    _ = c.sqlite3_bind_int(stmt, 1, mode);
    _ = c.sqlite3_bind_int(stmt, 2, status);
    _ = c.sqlite3_bind_text(stmt, 3, needle.ptr, @intCast(needle.len), null);
    _ = c.sqlite3_bind_int(stmt, 4, @intFromBool(popular));
    _ = c.sqlite3_bind_int(stmt, 5, offset);
    if (c.sqlite3_step(stmt) != c.SQLITE_ROW) return error.DatabaseQueryFailed;
    const json = c.sqlite3_column_text(stmt, 0) orelse return error.DatabaseQueryFailed;
    return allocator.dupe(u8, std.mem.span(json));
}
