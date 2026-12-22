'use strict';
/* JMA annual astronomical tide tables. Local, compressed chunks, no live cross-origin request. */
const CastoryTide=(()=>{
 const $=id=>document.getElementById(id), NS='http://www.w3.org/2000/svg';
 let index=null,indexPromise=null,station='',userPosition=null,selectedDay='',pendingPoint=null,initialized=false,fetchVersion=0,explicitStation=false,positionRequested=false,favoriteKey='',targetPoint=null,intent=0;
 const bundleCache=new Map(), today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo'}).format(new Date());
 const pad=n=>String(n).padStart(2,'0'),timeLabel=n=>pad(Math.floor(n/60))+':'+pad(n%60);
 function dateAdd(day,delta){const x=new Date(day+'T00:00:00Z');x.setUTCDate(x.getUTCDate()+delta);return x.toISOString().slice(0,10)}
 function validDate(day){return /^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day+'T00:00:00Z'))}
 function distance(lat,lon,s){const rad=x=>x*Math.PI/180,a=Math.sin(rad(s.lat-lat)/2)**2+Math.cos(rad(lat))*Math.cos(rad(s.lat))*Math.sin(rad(s.lon-lon)/2)**2;return 12742*Math.asin(Math.min(1,Math.sqrt(a)))}
 function nearest(lat,lon){const year=selectedDay.slice(0,4),list=Object.values(index?.stations||{}).filter(s=>s.files[year]);return list.sort((a,b)=>distance(lat,lon,a)-distance(lat,lon,b))[0]}
 function status(v){$('tideStatus').textContent=v;$('tideResult').hidden=!!v}
 function getIndex(){
  if(!indexPromise){indexPromise=fetch('./tide-data/index.json').then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.json()}).then(v=>{if(!v.stations||!Object.keys(v.stations).length)throw Error('empty');return index=v}).catch(e=>{indexPromise=null;throw e})}
  return indexPromise
 }
 function fillStations(){
  const q=$('tideStationSearch').value.trim().normalize('NFKC'),sel=$('tideStation'),year=selectedDay.slice(0,4);
  const list=Object.values(index.stations).filter(s=>s.files[year]&&(!q||s.name.normalize('NFKC').includes(q)||s.code.includes(q.toUpperCase())||s.code===station));
  sel.replaceChildren(...list.map(s=>new Option(s.name+'（'+s.code+'）',s.code)));
  if(list.some(s=>s.code===station))sel.value=station;
  else if(list.length){station=list[0].code;sel.value=station}
 }
 function favoriteRows(){return window.CastoryFavorites?.read()||[]}
 function setFavoriteKey(key){
  favoriteKey=key;$('tideFavorite').value=key;
  try{if(key)localStorage.setItem('castory-tide-favorite',key);else localStorage.removeItem('castory-tide-favorite')}catch{}
 }
 function manualStation(){
  intent++;setFavoriteKey('');targetPoint=null;pendingPoint=null;explicitStation=true;
  $('tideStationNote').textContent='選択した予測地点';
 }
 function refreshFavoriteOptions(){
  const rows=favoriteRows(),sel=$('tideFavorite'),f=rows.find(p=>p.key===favoriteKey);
  if(favoriteKey&&!f){manualStation()}
  sel.replaceChildren(new Option(rows.length?'お気に入りから選択':'お気に入り未登録',''),...rows.map(p=>{
   const where=window.CastoryFavorites.locality(p);return new Option(p.name+(where?'（'+where+'）':''),p.key)
  }));
  sel.disabled=rows.length===0;sel.value=favoriteKey;return f;
 }
 function showTarget(){
  if(!index||!targetPoint)return;
  const p=targetPoint,s=nearest(p.lat,p.lon);
  if(!s){++fetchVersion;status('この年の潮位表は未収録です');return}
  station=s.code;$('tideStationSearch').value='';fillStations();saveStation();
  $('tideStationNote').textContent=p.name+' → '+s.name+'（直線距離 約'+distance(p.lat,p.lon,s).toFixed(1)+'km）の予測潮位';
  render();
 }
 function choosePoint(lat,lon,name,kind='point'){
  if(kind!=='favorite')setFavoriteKey('');
  targetPoint={lat,lon,name:name||'選択地点',kind};explicitStation=kind!=='gps';showTarget();
 }
 function selectFavorite(key){
  const f=favoriteRows().find(p=>p.key===key);
  if(!f){manualStation();return}
  intent++;pendingPoint=null;setFavoriteKey(f.key);choosePoint(f.lat,f.lon,f.name,'favorite');
 }
 function refreshFavorites(){
  if(!initialized)return;
  const f=refreshFavoriteOptions();
  if(f&&index&&(!targetPoint||targetPoint.kind!=='favorite'||targetPoint.lat!==f.lat||targetPoint.lon!==f.lon||targetPoint.name!==f.name)){
   intent++;pendingPoint=null;choosePoint(f.lat,f.lon,f.name,'favorite');
  }
 }
 function findPosition(manual=false){
  if(!manual&&explicitStation)return;
  if(manual)intent++;
  const requestIntent=intent;
  if(userPosition){choosePoint(userPosition.lat,userPosition.lon,'現在地','gps');return}
  if(positionRequested&&!manual)return;positionRequested=true;
  const failure=()=>{if(requestIntent!==intent||(!manual&&explicitStation))return;const msg='現在地を取得できません。地点を選んでください';$('tideStationNote').textContent=targetPoint?$('tideStationNote').textContent+' ／ '+msg:msg};
  if(!navigator.geolocation){failure();return}
  navigator.geolocation.getCurrentPosition(p=>{userPosition={lat:p.coords.latitude,lon:p.coords.longitude};if(requestIntent===intent&&(manual||!explicitStation)){pendingPoint=null;choosePoint(userPosition.lat,userPosition.lon,'現在地','gps')}},failure,{enableHighAccuracy:false,timeout:8000,maximumAge:60000});
 }
 async function open(){
  if(!initialized){initialized=true;selectedDay=today();$('tideDate').value=selectedDay;
   try{favoriteKey=localStorage.getItem('castory-tide-favorite')||''}catch{}
   if(favoriteKey)explicitStation=true;
   $('tideFavorite').onchange=()=>selectFavorite($('tideFavorite').value);
   $('tideStationSearch').oninput=()=>{if(!index)return;const old=station;fillStations();if(station!==old){manualStation();saveStation();render()}};
   $('tideStation').onchange=()=>{if(!index)return;station=$('tideStation').value;manualStation();saveStation();render()};
   $('tideDate').onchange=()=>changeDate($('tideDate').value);
   $('tidePrev').onclick=()=>changeDate(dateAdd(selectedDay,-1));$('tideNext').onclick=()=>changeDate(dateAdd(selectedDay,1));$('tideToday').onclick=()=>changeDate(today());$('tideNearest').onclick=()=>findPosition(true);
  }
  refreshFavoriteOptions();
  if(!index){status('地点データを読み込み中…');try{await getIndex()}catch(e){status('潮汐データの読み込みに失敗しました。潮汐タブを開き直してください。');return}
   const years=index.years.map(Number);$('tideDate').min=Math.min(...years)+'-01-01';$('tideDate').max=Math.max(...years)+'-12-31';
   try{station=localStorage.getItem('castory-tide-station')||''}catch{}
   if(!index.stations[station]?.files[selectedDay.slice(0,4)])station=index.stations.OS?.files[selectedDay.slice(0,4)]?'OS':Object.values(index.stations).find(v=>v.files[selectedDay.slice(0,4)])?.code||'';
   fillStations();
  }
  if(pendingPoint){const p=pendingPoint;pendingPoint=null;choosePoint(p.lat,p.lon,p.name);return}
  const f=refreshFavoriteOptions();
  if(f){choosePoint(f.lat,f.lon,f.name,'favorite');return}
  if(userPosition&&!explicitStation){choosePoint(userPosition.lat,userPosition.lon,'現在地','gps');return}
  if(targetPoint){showTarget();return}
  render();if(!explicitStation)findPosition();
 }
 function saveStation(){try{localStorage.setItem('castory-tide-station',station)}catch{}}
 function changeDate(day){if(!validDate(day))return;selectedDay=day;$('tideDate').value=day;if(!index)return;if(targetPoint){showTarget();return}if(!index.stations[station]?.files[day.slice(0,4)]){++fetchVersion;status('この地点・年の潮位データは未収録です。他の日付を選んでください');return}fillStations();render()}
 async function readBundle(file){
  if(bundleCache.has(file))return bundleCache.get(file);
  const p=(async()=>{const r=await fetch('./tide-data/'+file);if(!r.ok)throw Error('HTTP '+r.status);
   const bytes=new Uint8Array(await r.arrayBuffer());if(bytes[0]!==31||bytes[1]!==139)return JSON.parse(new TextDecoder().decode(bytes));if(typeof DecompressionStream==='undefined')throw Error('このブラウザは圧縮データに未対応です');const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));return new Response(stream).json()})();
  bundleCache.set(file,p);try{const b=await p;while(bundleCache.size>6)bundleCache.delete(bundleCache.keys().next().value);return b}catch(e){bundleCache.delete(file);throw e}
 }
 function dayOfYear(day){const d=new Date(day+'T00:00:00Z');return Math.round((d-Date.UTC(d.getUTCFullYear(),0,1))/86400000)}
 async function render(){
  const id=++fetchVersion,day=selectedDay,code=station,st=index?.stations[code],year=day.slice(0,4);if(!st||!st.files[year]){status('この地点・年の潮位データは未収録です');return}
  status('潮位表を読み込み中…');
  try{
   const data=await readBundle(st.files[year]),rows=data[code],i=dayOfYear(day),current=rows?.[i];
   if(id!==fetchVersion)return;if(!current)throw Error('日付データなし');
   const hourly=current[0],events=current[1],next=rows[i+1]?.[0]?.[0];
   status('');$('tideResult').hidden=false;$('tideChartTitle').textContent=st.name+'　'+day.slice(5).replace('-','/');
   $('tideOfficial').href='https://www.data.jma.go.jp/kaiyou/db/tide/suisan/suisan.php?stn='+encodeURIComponent(code)+'&ys='+year+'&ms='+day.slice(5,7)+'&ds='+day.slice(8,10)+'&ye='+year+'&me='+day.slice(5,7)+'&de='+day.slice(8,10)+'&LV=DL&S_HILO=on&S_HRGR=on';
   if(!$('tideStationNote').textContent)$('tideStationNote').textContent='表示地点：'+st.name;
   draw(hourly,events,next,day);
   for(const [id,type] of [['tideHigh',1],['tideLow',0]]){
    const box=$(id);box.replaceChildren();const filtered=events.filter(e=>e[2]===type);
    for(const [minute,height] of filtered){const row=document.createElement('div');row.className='tide-event-row';const t=document.createElement('span'),h=document.createElement('span');t.textContent=timeLabel(minute);h.textContent=height+'cm';row.append(t,h);box.append(row)}
    if(!filtered.length)box.textContent='該当なし';
   }
   $('tideHourList').replaceChildren(...hourly.map((v,h)=>{const el=document.createElement('div');el.textContent=pad(h)+':00  '+v+'cm';return el}))
  }catch(e){if(id===fetchVersion)status('潮位表を取得できませんでした。'+e.message+'。日付・地点を変更して再試行してください。')}
 }
 function draw(hourly,events,next,day){
  const W=360,H=256,L=36,R=12,T=43,B=54,pl=W-L-R,ph=H-T-B;
  const values=[...hourly,...events.map(e=>e[1]),...(Number.isFinite(next)?[next]:[])],min=Math.floor((Math.min(...values)-8)/25)*25,max=Math.ceil((Math.max(...values)+8)/25)*25;
  const x=m=>L+pl*m/1440,y=v=>T+ph*(max-v)/Math.max(25,max-min);
  const element=(tag,attrs,content)=>{const node=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))node.setAttribute(k,String(v));if(content!==undefined)node.textContent=content;return node};
  const svg=element('svg',{viewBox:'0 0 '+W+' '+H,role:'img','aria-label':'気象庁予測潮位。横軸は時間、縦軸はセンチ'});
  const step=Math.max(25,Math.ceil((max-min)/100)*25);
  for(let v=min;v<=max;v+=step){svg.append(element('line',{x1:L,x2:W-R,y1:y(v),y2:y(v),stroke:'#d8e5e4','stroke-width':1}));svg.append(element('text',{x:L-5,y:y(v)+3,'text-anchor':'end','font-size':10,fill:'#63757d'},v))}
  for(let h=0;h<=24;h+=4){svg.append(element('line',{x1:x(h*60),x2:x(h*60),y1:T,y2:H-B,stroke:'#e5edeb','stroke-width':1}));svg.append(element('text',{x:x(h*60),y:H-8,'text-anchor':'middle',fill:'#63757d','font-size':10},pad(h)))}
  // Insert the published extrema as samples, so chart maxima/minima match JMA values.
  const points=hourly.map((v,h)=>[h*60,v]);if(Number.isFinite(next))points.push([1440,next]);
  for(const [m,v] of events){const i=points.findIndex(a=>a[0]===m);if(i>=0)points[i]=[m,v];else points.push([m,v])}points.sort((a,b)=>a[0]-b[0]);
  const path=points.map(([m,v],i)=>(i?'L':'M')+x(m)+' '+y(v)).join(' ');
  svg.append(element('path',{d:path+' L'+x(points[points.length-1][0])+' '+(H-B)+' L'+L+' '+(H-B)+' Z',fill:'#d6eeec',stroke:'none'}));
  svg.append(element('path',{d:path,fill:'none',stroke:'#087e77','stroke-width':2.4,'stroke-linecap':'round','stroke-linejoin':'round'}));
  // Label every published high and low tide with its exact time and height.
  // Prefer the high-side / low-side of the point, but keep boxes within the chart and apart.
  for(const [m,v,type] of events){svg.append(element('circle',{cx:x(m),cy:y(v),r:4,fill:type?'#c9601d':'#277ea5',stroke:'white','stroke-width':1.4}))}
  const occupied=[], clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
  const bw=61,bh=33;
  for(const [m,v,type] of events){
   const px=x(m),py=y(v),preferredY=type?py-bh-9:py+9;
   const candidates=[];
   for(const dy of [0,type?-15:15,type?15:-15,type?-30:30]){
    for(const dx of [0,-24,24,-50,50,-76,76]){
     const bx=clamp(px-bw/2+dx,4,W-bw-4),by=clamp(preferredY+dy,3,H-B+16);
     const overlaps=occupied.reduce((n,b)=>n+Math.max(0,Math.min(bx+bw+3,b.x+bw+3)-Math.max(bx-3,b.x-3))*Math.max(0,Math.min(by+bh+3,b.y+bh+3)-Math.max(by-3,b.y-3)),0);
     // Never prefer a box that covers an extrema marker.
     const markerOverlap=events.filter(e=>x(e[0])>=bx-5&&x(e[0])<=bx+bw+5&&y(e[1])>=by-5&&y(e[1])<=by+bh+5).length;
     candidates.push({x:bx,y:by,score:overlaps*100+markerOverlap*5000+Math.abs(bx+bw/2-px)+Math.abs(by-preferredY)*1.7});
    }
   }
   const b=candidates.sort((a,b)=>a.score-b.score)[0];occupied.push(b);
   const col=type?'#a54c10':'#146183',bg=type?'#fff4e8':'#eaf6fc',border=type?'#e5a879':'#8fc6e1';
   const g=element('g',{'aria-label':(type?'満潮':'干潮')+' '+timeLabel(m)+' '+v+'cm','pointer-events':'none'});
   const lx=clamp(px,b.x+4,b.x+bw-4),ly=type?b.y+bh:b.y;
   g.append(element('line',{x1:px,y1:py,x2:lx,y2:ly,stroke:col,'stroke-width':1.1,'stroke-opacity':.8}));
   g.append(element('rect',{x:b.x,y:b.y,width:bw,height:bh,rx:6,fill:bg,stroke:border,'stroke-width':.8}));
   g.append(element('text',{x:b.x+bw/2,y:b.y+13,'text-anchor':'middle','font-size':12,'font-weight':600,fill:col},timeLabel(m)));
   g.append(element('text',{x:b.x+bw/2,y:b.y+27,'text-anchor':'middle','font-size':13,'font-weight':750,fill:col},v+'cm'));
   svg.append(g);
  }
  if(day===today()){const now=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Tokyo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date()).split(':').map(Number);const m=now[0]*60+now[1];svg.append(element('line',{x1:x(m),x2:x(m),y1:T,y2:H-B,stroke:'#0b252c','stroke-width':1,'stroke-dasharray':'3 3'}))}
  const cursor=element('line',{x1:L,x2:L,y1:T,y2:H-B,stroke:'#173b54','stroke-width':1.2,visibility:'hidden'});const dot=element('circle',{cx:L,cy:T,r:4,fill:'#173b54',stroke:'white','stroke-width':1.5,visibility:'hidden'});svg.append(cursor,dot);
  const selectHour=h=>{const hh=Math.max(0,Math.min(23,h)),v=hourly[hh],cx=x(hh*60);cursor.setAttribute('x1',cx);cursor.setAttribute('x2',cx);cursor.setAttribute('visibility','visible');dot.setAttribute('cx',cx);dot.setAttribute('cy',y(v));dot.setAttribute('visibility','visible');$('tideCursor').textContent=pad(hh)+':00　予測 '+v+'cm'};
  let hour=0;svg.addEventListener('pointerdown',e=>{const b=svg.getBoundingClientRect(),m=(W*(e.clientX-b.left)/b.width-L)/pl*24;hour=Math.round(m);selectHour(hour)});
  $('tideChart').onkeydown=e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();hour=Math.max(0,Math.min(23,hour+(e.key==='ArrowRight'?1:-1)));selectHour(hour)}};
  $('tideChart').replaceChildren(svg);$('tideCursor').textContent='グラフをタップすると時刻と潮位を表示';
 }
 function location(lat,lon){userPosition={lat,lon};if(index&&initialized&&!explicitStation&&$('tidePage').classList.contains('active')&&!pendingPoint)choosePoint(lat,lon,'現在地','gps')}
 function forPoint(lat,lon,name){intent++;pendingPoint={lat,lon,name};explicitStation=true;if(initialized)setFavoriteKey('');open()}
 return {open,location,forPoint,refreshFavorites,dayOfYear,dateAdd,distance};
})();
window.CastoryTide=CastoryTide;
