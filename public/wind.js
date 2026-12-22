/* CASTORY wind forecast layer. Open-Meteo hourly 10 m forecast, requested only while visible. */
(function(root){
'use strict';
const HOURS=[0,1,2,3,5,10],TTL=15*60*1000,MIN_REQUEST_INTERVAL=2000;
const COLORS=['#087c63','#146cba','#997000','#c55220','#b31d43'];
const DIRS=['北','北北東','北東','東北東','東','東南東','南東','南南東','南','南南西','南西','西南西','西','西北西','北西','北北西'];
const finite=n=>typeof n==='number'&&Number.isFinite(n);
const normalized=d=>((d%360)+360)%360;
const direction=d=>DIRS[Math.round(normalized(d)/22.5)%16];
const toward=d=>normalized(d+180);
const category=s=>s<2?0:s<4?1:s<6?2:s<10?3:4;
const color=s=>COLORS[category(s)];
const round05=n=>Math.round(n*20)/20;
const forecastTime=(offset,now=Date.now())=>Math.round((now+offset*3600000)/3600000)*3600;
const jst=t=>new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(t*1000));
const formatSpeed=s=>s.toFixed(1);
function readAt(data,time){
 const h=data?.hourly,i=h?.time?.indexOf(time);
 if(!Number.isInteger(i)||i<0)return null;
 const speed=h.wind_speed_10m?.[i],dir=h.wind_direction_10m?.[i],gust=h.wind_gusts_10m?.[i];
 if(!finite(speed)||speed<0||!finite(dir))return null;
 return {speed,dir:normalized(dir),gust:finite(gust)&&gust>=0?gust:null,time};
}
function snap(lat,lon){const a=Math.max(-85,Math.min(85,round05(lat))),b=round05(((lon+180)%360+360)%360-180);return {lat:a,lon:b===180?-180:b,key:a.toFixed(2)+','+(b===180?-180:b).toFixed(2)}}
function grid(map){
 const size=map.getSize();if(size.x<40||size.y<40||(map.getContainer&&(map.getContainer().clientWidth<40||map.getContainer().clientHeight<40)))return [];
 const b=map.getBounds(),c=map.getCenter(),latSpan=Math.abs(b.getNorth()-b.getSouth()),lngSpan=Math.abs(b.getEast()-b.getWest());
 const cols=Math.max(1,Math.min(4,Math.round(size.x/150),Math.ceil(lngSpan/.075)));
 const rows=Math.max(1,Math.min(3,Math.round(size.y/140),Math.ceil(latSpan/.075)));
 const result=[],keys=new Set();
 // Centre is always included; sample the remaining visible area, sparingly.
 function add(p,center=false){if(!finite(p.lat)||!finite(p.lng))return;const s=snap(p.lat,p.lng);if(keys.has(s.key))return;keys.add(s.key);result.push({...s,display:[p.lat,p.lng],center});}
 add(c,true);
 for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){const p=map.containerPointToLatLng([size.x*(x+.5)/cols,size.y*(y+.5)/rows]);add(p)}
 return result;
}
function urlFor(points){const q=new URLSearchParams({latitude:points.map(p=>p.lat.toFixed(2)).join(','),longitude:points.map(p=>p.lon.toFixed(2)).join(','),hourly:'wind_speed_10m,wind_direction_10m,wind_gusts_10m',wind_speed_unit:'ms',timeformat:'unixtime',forecast_hours:'16',past_hours:'1',cell_selection:'nearest',timezone:'GMT'});return 'https://api.open-meteo.com/v1/forecast?'+q.toString()}
function mount(map,L){
 const $=id=>document.getElementById(id),toggle=$('windToggle'),panel=$('windPanel'),status=$('windStatus'),title=$('windWhen'),info=$('windCenter');
 if(!toggle||!panel)return;
 const pane=map.createPane('windPane');pane.style.zIndex='460';
 const layer=L.layerGroup(),cache=new Map();
 let active=false,hour=0,seq=0,timer=null,pending=null,lastRequest=0,refreshInterval=null,backoffUntil=0;
 const buttons=[...panel.querySelectorAll('[data-wind-hour]')];
 function cached(p,time,now){const a=cache.get(p.key);return a&&now-a.at<TTL&&readAt(a.data,time)}
 function setStatus(t){status.textContent=t;status.hidden=!t}
 function marker(p,v){
  const fill=color(v.speed),s=category(v.speed),sz=27+s*3,angle=toward(v.dir),calm=v.speed<.5;
  const arrow=calm?'<circle cx="20" cy="20" r="6" fill="'+fill+'" stroke="white" stroke-width="2"/>':'<g transform="rotate('+angle+' 20 20)"><path d="M20 2 L31 18 L24 18 L24 36 L16 36 L16 18 L9 18 Z" fill="'+fill+'" stroke="white" stroke-width="1.8" stroke-linejoin="round"/></g>';
  const html='<div class="wind-icon" style="--wind-color:'+fill+'"><svg viewBox="0 0 40 40" width="'+sz+'" height="'+sz+'" aria-hidden="true">'+arrow+'</svg><span>'+formatSpeed(v.speed)+'</span></div>';
  const ico=L.divIcon({className:'wind-marker',html,iconSize:[52,sz+19],iconAnchor:[26,sz/2]});
  const name=(calm?'微風':direction(v.dir)+'の風')+' '+formatSpeed(v.speed)+' m/s';
  const m=L.marker(p.display,{icon:ico,pane:'windPane',keyboard:true,title:name,alt:name,zIndexOffset:p.center?100:0,bubblingMouseEvents:false});
  const el=document.createElement('div');el.className='wind-popup';
  const h=document.createElement('strong');h.textContent=jst(v.time)+' の風予報';el.append(h);
  const body=document.createElement('div');body.textContent=name;el.append(body);
  if(v.gust!==null){const g=document.createElement('div');g.textContent='最大瞬間風速（予報） '+formatSpeed(v.gust)+' m/s';el.append(g)}
  const note=document.createElement('small');note.textContent='付近の気象モデル格子・地上10m';el.append(note);m.bindPopup(el,{closeButton:true,maxWidth:230});m.addTo(layer);
 }
 function draw(points,time,now){
  layer.clearLayers();let count=0,center=null;
  for(const p of points){const v=cached(p,time,now);if(!v)continue;marker(p,v);count++;if(p.center)center=v}
  if(center){
   const dir=center.speed<.5?'微風':direction(center.dir)+'の風';
   info.textContent='中心付近 '+dir+' '+formatSpeed(center.speed)+' m/s'+(center.gust!==null?' ／ 瞬間 '+formatSpeed(center.gust)+' m/s':'');
   info.style.color=color(center.speed);
  } else {info.textContent='中心付近 —';info.style.color=''}
  return count;
 }
 async function requestBatch(points){
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),24000);
  try{
   const r=await fetch(urlFor(points),{signal:controller.signal,cache:'no-store'});
   if(!r.ok){if(r.status===429)backoffUntil=Date.now()+60000;throw Error('HTTP '+r.status)}
   const raw=await r.json(),arr=Array.isArray(raw)?raw:[raw];if(arr.length!==points.length)throw Error('地点数の不一致');
   const now=Date.now();let okCount=0;
   for(let i=0;i<points.length;i++){
    const data=arr[i];if(!data?.hourly?.time?.length||!data.hourly.wind_speed_10m||!data.hourly.wind_direction_10m)continue;
    cache.delete(points[i].key);cache.set(points[i].key,{data,at:now});okCount++;
   }
   while(cache.size>250)cache.delete(cache.keys().next().value);
   if(!okCount)throw Error('予報データなし');
  }finally{clearTimeout(timeout)}
 }
 async function request(points,onBatch){
  // Keep each operation small so a slow distant model does not block the central reading.
  const groups=points.length>1?[[points[0]],...Array.from({length:Math.ceil((points.length-1)/3)},(_,i)=>points.slice(1+i*3,4+i*3))]:[points];
  let index=0,success=0,firstError=null;
  async function worker(){while(index<groups.length){const batch=groups[index++];try{await requestBatch(batch);success++;onBatch()}catch(e){firstError=firstError||e}}}
  await Promise.all(Array.from({length:Math.min(3,groups.length)},worker));
  if(!success&&firstError)throw firstError;
 }
 function schedule(delay=0){clearTimeout(timer);const id=++seq;if(active)timer=setTimeout(()=>update(id),delay)}
 async function update(id){
  if(!active||id!==seq)return;
  const points=grid(map);if(!points.length)return;
  const now=Date.now(),time=forecastTime(hour,now);title.textContent=jst(time)+' の予報';
  const found=draw(points,time,now);
  const missing=points.filter(p=>!cached(p,time,now));
  if(!missing.length){setStatus('');return}
  setStatus(found?'風予報を更新中…':'風予報を読み込み中…');
  if(backoffUntil>now){setStatus('取得回数の上限に達しました。少し待って再表示してください。');return}
  if(pending){try{await pending}catch{}if(active&&id===seq)update(id);return}
  const wait=MIN_REQUEST_INTERVAL-(now-lastRequest);
  if(wait>0){timer=setTimeout(()=>update(id),wait);return}
  lastRequest=now;
  const job=request(missing,()=>{if(active&&id===seq){draw(points,time,Date.now());setStatus('周辺の風予報を更新中…')}});pending=job;
  let error=null;try{await job}catch(e){error=e}finally{if(pending===job)pending=null}
  if(!active||id!==seq)return;
  const loaded=draw(points,time,Date.now());
  if(error){setStatus(backoffUntil>Date.now()?'取得回数の上限に達しました。少し待って再表示してください。':(loaded?'一部の風予報を取得できませんでした。':'風予報を取得できませんでした。通信を確認して風を入れ直してください。'));return}
  setStatus(loaded<points.length?'一部の地点で風予報がありません。':'');
 }
 function setHour(n){if(!HOURS.includes(n))return;hour=n;buttons.forEach(b=>b.setAttribute('aria-pressed',String(Number(b.dataset.windHour)===hour)));if(active)schedule()}
 function setActive(on){
  active=on;toggle.setAttribute('aria-pressed',String(on));toggle.textContent=on?'風 ON':'風';panel.hidden=!on;map.getContainer().classList.toggle('wind-active',on);
  if(on){layer.addTo(map);setHour(hour);requestAnimationFrame(()=>{map.invalidateSize();schedule(100)});refreshInterval=setInterval(()=>schedule(),60000)}
  else{clearInterval(refreshInterval);seq++;clearTimeout(timer);layer.clearLayers();map.removeLayer(layer);setStatus('');requestAnimationFrame(()=>map.invalidateSize())}
 }
 toggle.onclick=()=>setActive(!active);
 buttons.forEach(b=>b.onclick=()=>setHour(Number(b.dataset.windHour)));
 map.on('moveend resize',()=>{if(active)schedule(350)});
 return{setActive};
}
const api={mount,HOURS,category,color,direction,toward,forecastTime,readAt,snap,grid,urlFor,jst};
if(typeof module==='object'&&module.exports)module.exports=api;else root.CastoryWind=api;
})(typeof window!=='undefined'?window:globalThis);
