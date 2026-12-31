export async function browse(app,get,esc){
  document.title='beatmaps · kai'
  if(!document.querySelector('link[href="/assets/maps.css"]')){
    const style=document.createElement('link')
    style.rel='stylesheet'
    style.href='/assets/maps.css'
    document.head.append(style)
  }
  const params=new URLSearchParams(location.search)
  const modes=['osu!','taiko','catch','mania']
  const states=['all statuses','','pending','ranked','approved','qualified','loved','kai ranked']
  const options=names=>names.map((s,i)=>s?`<option value="${i}">${s}</option>`:'').join('')
  app.innerHTML=`<div class="map-browser">
    <h1>beatmaps<i>.</i></h1>
    <form class="map-filters" role="search">
      <input type="search" name="q" maxlength="100" aria-label="search beatmaps" placeholder="song, artist, mapper or id" autocomplete="off">
      <select name="mode" aria-label="ruleset"><option value="-1">all modes</option>${options(modes)}</select>
      <select name="status" aria-label="rank status">${options(states)}</select>
      <select name="sort" aria-label="sort"><option value="recent">recently updated</option><option value="plays">most played</option></select>
      <button type="reset">clear</button>
    </form>
    <div class="map-feedback" role="status"></div>
    <div class="map-results"></div>
    <button class="map-more" type="button" hidden>show more</button>
    <audio preload="none"></audio>
  </div>`
  const root=app.querySelector('.map-browser'),form=root.querySelector('form'),feedback=root.querySelector('.map-feedback')
  const results=root.querySelector('.map-results'),more=root.querySelector('.map-more'),audio=root.querySelector('audio')
  for(const field of form.querySelectorAll('[name]')){
    const value=params.get(field.name)
    if(value!==null && (!field.options||Array.from(field.options).some(o=>o.value===value)))field.value=value
  }
  let token=0,offset=0,timer,playing
  function stop(){
    audio.pause()
    if(playing)playing.setAttribute('aria-pressed','false')
    playing=null
  }
  audio.onended=stop
  results.onclick=async event=>{
    const button=event.target.closest('[data-preview]')
    if(!button)return
    const same=button===playing
    stop()
    if(same)return
    playing=button
    const id=Number(button.dataset.preview)
    const path='/preview/'+id+'.mp3'
    audio.src=path
    button.setAttribute('aria-pressed','true')
    try{await audio.play()}catch(error){
      if(playing!==button||error.name==='AbortError')return
      if(id>0&&id<100000000&&error.name!=='NotAllowedError'){
        audio.src='https://b.ppy.sh'+path
        try{await audio.play();return}catch{}
      }
      if(playing===button){stop();feedback.textContent='couldn’t play this preview'}
    }
  }
  function row(b){
    const id=Number(b.id),secs=Math.round(b.duration),low=Number(b.low).toFixed(2),high=Number(b.high).toFixed(2)
    const stars=high==='0.00'?'':(low===high||low==='0.00'?high:low+' – '+high)+' ★'
    return `<article class="map-entry">
      <button data-preview="${id}" type="button" aria-label="preview ${esc(b.title)}" aria-pressed="false">
        <img loading="lazy" src="/beatmaps/${id}/covers/cover.jpg" alt="">
      </button>
      <a class="map-name" href="/beatmapsets/${id}"><strong>${esc(b.title)}</strong>
        <span>${esc(b.artist)} · mapped by ${esc(b.creator)}</span>
        <small><b>${states[b.status]}</b> · ${b.diffs} ${b.diffs===1?'difficulty':'difficulties'} · ${Number(b.plays).toLocaleString()} plays</small>
      </a>
      <div class="map-numbers"><strong>${stars}</strong><span>${Math.floor(secs/60)}:${String(secs%60).padStart(2,'0')} · ${Math.round(b.bpm)} bpm</span></div>
      <a class="map-save" href="https://beatmaps.kai.ovh/d/${id}" aria-label="download ${esc(b.title)}" title="download .osz"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5"/></svg></a>
    </article>`
  }
  async function load(reset){
    clearTimeout(timer)
    const request=++token,query=new URLSearchParams(new FormData(form))
    if(reset){
      offset=0
      stop()
      results.replaceChildren()
      history.replaceState(null,'','/beatmapsets?'+query)
    }
    query.set('offset',offset)
    more.hidden=true
    feedback.textContent='loading beatmaps…'
    try{
      const data=await get('/api/v1/beatmapsets?'+query)
      if(token!==request||!root.isConnected)return
      results.insertAdjacentHTML('beforeend',data.map(row).join(''))
      offset+=data.length
      const total=Number(data[0]?.total||offset)
      feedback.textContent=total?offset+' of '+total.toLocaleString()+(total===1?' set':' sets'):'no maps found. try clearing a filter.'
      more.textContent='show more'
      more.hidden=offset>=total||offset>10000
    }catch{
      if(token!==request)return
      feedback.textContent='couldn’t load beatmaps'
      more.textContent='try again'
      more.hidden=false
    }
  }
  more.onclick=()=>load(false)
  form.onsubmit=e=>{e.preventDefault();load(true)}
  form.onreset=()=>setTimeout(()=>load(true),0)
  form.oninput=e=>{
    token++
    clearTimeout(timer)
    more.hidden=true
    timer=setTimeout(()=>load(true),e.target.type==='search'?300:0)
  }
  window.addEventListener('pagehide',stop,{once:true})
  await load(true)
}
