/* Lightweight standalone vector-tile renderer for Leaflet; no WebGL required. */
(function(root){
'use strict';
class Reader {
 constructor(bytes){this.b=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes);this.p=0;this.dv=new DataView(this.b.buffer,this.b.byteOffset,this.b.byteLength)}
 u(){let n=0,s=1;while(this.p<this.b.length){const a=this.b[this.p++];n+=(a&127)*s;if(!(a&128))return n;s*=128;if(s>2**56)throw Error('Invalid varint')}throw Error('Truncated varint')}
 bytes(){const n=this.u(),start=this.p;this.p+=n;if(this.p>this.b.length)throw Error('Truncated field');return this.b.subarray(start,this.p)}
 string(){return new TextDecoder().decode(this.bytes())}
 skip(w){if(w===0)this.u();else if(w===1)this.p+=8;else if(w===2){const n=this.u();this.p+=n}else if(w===5)this.p+=4;else throw Error('Unsupported wire '+w)}
}
function fields(bytes,fn){const r=new Reader(bytes);while(r.p<r.b.length){const t=r.u(),f=Math.floor(t/8),w=t%8;if(!fn(r,f,w))r.skip(w)}}
function packed(bytes){const r=new Reader(bytes),a=[];while(r.p<r.b.length)a.push(r.u());return a}
const zz=n=>n%2?-(n+1)/2:n/2;
function value(bytes){let v;fields(bytes,(r,f,w)=>{if(f===1&&w===2)v=r.string();else if(f===2&&w===5){v=r.dv.getFloat32(r.p,true);r.p+=4}else if(f===3&&w===1){v=r.dv.getFloat64(r.p,true);r.p+=8}else if([4,5,6,7].includes(f)&&w===0){v=r.u();if(f===6)v=zz(v);if(f===7)v=!!v}else return false;return true});return v}
function feature(bytes,keys,values){let tags=[],g=[],type=0;fields(bytes,(r,f,w)=>{if(f===2&&w===2)tags=packed(r.bytes());else if(f===3&&w===0)type=r.u();else if(f===4&&w===2)g=packed(r.bytes());else return false;return true});const props=Object.create(null);for(let i=0;i+1<tags.length;i+=2)props[keys[tags[i]]]=values[tags[i+1]];return {props,type,g}}
function decode(bytes,allowed){const layers=Object.create(null);fields(bytes,(r,f,w)=>{if(f!==3||w!==2)return false;const part=r.bytes(),raw=[],keys=[],values=[];let name='',extent=4096;fields(part,(q,k,v)=>{if(k===1&&v===2)name=q.string();else if(k===2&&v===2)raw.push(q.bytes());else if(k===3&&v===2)keys.push(q.string());else if(k===4&&v===2)values.push(value(q.bytes()));else if(k===5&&v===0)extent=q.u();else return false;return true});if(allowed.has(name)&&extent>0)layers[name]={extent,features:raw.map(x=>feature(x,keys,values))};return true});return layers}
const OM=new Set(['water','landcover','landuse','waterway','transportation','place','poi','boundary']),GS=new Set(['wstructurea','structurel','coastline']);
const cache=new Map();const land='#dfeccb',water='#acd6e5',sand='#eee4cb',grey='#b8babb';
function cached(url,allowed){if(cache.has(url)){const item=cache.get(url);cache.delete(url);cache.set(url,item);return item}const p=fetch(url,{mode:'cors',cache:'force-cache'}).then(r=>{if(r.status===204||r.status===404)return Object.create(null);if(!r.ok)throw Error('Tile HTTP '+r.status);return r.arrayBuffer()}).then(b=>b instanceof ArrayBuffer?decode(b,allowed):b).catch(e=>{cache.delete(url);throw e});cache.set(url,p);if(cache.size>112)cache.delete(cache.keys().next().value);return p}
function location(tile,limit){const z=Math.min(tile.z,limit),scale=2**(tile.z-z),x=Math.floor(tile.x/scale),y=Math.floor(tile.y/scale);return{z,x,y,scale,ox:(tile.x-x*scale)*256,oy:(tile.y-y*scale)*256}}
function urlFor(template,p){return template.replace('{z}',p.z).replace('{x}',p.x).replace('{y}',p.y)}
function geometry(g,visit){let x=0,y=0,i=0;while(i<g.length){const cmd=g[i++],op=cmd%8,n=Math.floor(cmd/8);if(!n)break;if(op===1||op===2){for(let j=0;j<n&&i+1<g.length;j++){x+=zz(g[i++]);y+=zz(g[i++]);visit(x,y,op===1)}}else if(op===7){visit(null,null,false)}else break}}
function path(ctx,f,fac,ox,oy){
 ctx.beginPath();
 geometry(f.g,(x,y,move)=>{
  if(x===null){ctx.closePath();return}
  const a=x*fac-ox,b=y*fac-oy;
  if(move)ctx.moveTo(a,b);else ctx.lineTo(a,b);
 });
}
function drawLayer(ctx,layers,key,p,choose){const l=layers[key];if(!l)return;const fac=256*p.scale/l.extent;for(const f of l.features){const style=choose(f.props,f.type);if(!style)continue;path(ctx,f,fac,p.ox,p.oy);if(style.fill){ctx.fillStyle=style.fill;ctx.fill('evenodd')}if(style.stroke){ctx.strokeStyle=style.stroke;ctx.lineWidth=style.width||1;ctx.lineJoin='round';ctx.lineCap='round';ctx.stroke()}}}
const main=new Set(['motorway','trunk','primary','secondary','tertiary']),access=new Set(['minor','service','track','path']);
function renderOM(ctx,ls,p,z){ctx.fillStyle=land;ctx.fillRect(0,0,256,256);drawLayer(ctx,ls,'water',p,(v,t)=>t===3&&v.brunnel!=='tunnel'?{fill:water}:null);for(const k of ['landcover','landuse'])drawLayer(ctx,ls,k,p,(v,t)=>t===3&&(v.class==='sand'||v.class==='beach'||v.subclass==='beach'||v.subclass==='sand')?{fill:sand}:null);if(z>=8)drawLayer(ctx,ls,'waterway',p,(v,t)=>t===2&&v.brunnel!=='tunnel'?{stroke:water,width:Math.min(2.5,.5+(z-8)*.18)}:null);if(z>=6)drawLayer(ctx,ls,'transportation',p,(v,t)=>t===2&&main.has(v.class)?{stroke:'#fff',width:Math.min(4,.6+(z-6)*.25)}:z>=14&&t===2&&access.has(v.class)?{stroke:'#fff',width:1.3}:null);if(z<=7)drawLayer(ctx,ls,'boundary',p,(v,t)=>t===2&&Number(v.admin_level)===2?{stroke:'#bdcab4',width:.65}:null)}
function renderGS(ctx,ls,p,z){drawLayer(ctx,ls,'wstructurea',p,(v,t)=>Number(v.ftCode)===5411&&t===3?{fill:grey,stroke:'#a8abad',width:.6}:null);drawLayer(ctx,ls,'structurel',p,(v,t)=>Number(v.ftCode)===5511&&t===2?{stroke:grey,width:Math.min(4,1.5+(z-14)*.5)}:null);drawLayer(ctx,ls,'coastline',p,(v,t)=>Number(v.ftCode)===5103&&t===2?{stroke:grey,width:Math.min(3.5,1.2+(z-14)*.45)}:null)}
let tileJSON;
function template(){if(!tileJSON)tileJSON=fetch('https://tiles.openfreemap.org/planet',{mode:'cors'}).then(r=>{if(!r.ok)throw Error('TileJSON');return r.json()}).then(j=>{if(!j.tiles?.[0])throw Error('Tile template');return j.tiles[0]}).catch(()=> 'https://tiles.openfreemap.org/planet/20261214_190122_pt/{z}/{x}/{y}.pbf');return tileJSON}
function createLayer(L){return new (L.GridLayer.extend({createTile(coords,done){const el=document.createElement('canvas'),dpr=Math.min(2,window.devicePixelRatio||1);el.width=el.height=256*dpr;const ctx=el.getContext('2d');ctx.scale(dpr,dpr);ctx.fillStyle=water;ctx.fillRect(0,0,256,256);const p=location(coords,14),s=location(coords,16);template().then(t=>cached(urlFor(t,p),OM)).then(ls=>{renderOM(ctx,ls,p,coords.z);done(null,el);if(coords.z>=14)cached(urlFor('https://cyberjapandata.gsi.go.jp/xyz/experimental_bvmap/{z}/{x}/{y}.pbf',s),GS).then(gs=>renderGS(ctx,gs,s,coords.z)).catch(()=>{})}).catch(e=>done(e,el));return el}}))({tileSize:256,maxZoom:21,keepBuffer:1,updateWhenIdle:true,attribution:'<a href="https://openfreemap.org/">OpenFreeMap</a> © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · <a href="https://maps.gsi.go.jp/vector/">国土地理院</a>'})}
// Share the vector tile cache with the light basemap. Place labels in a
// separate pane so names spanning two tiles aren't clipped at tile edges.
function mountContext(map,L,checkbox){
 const pane=map.createPane('placeNames');
 pane.style.cssText='z-index:425;pointer-events:none';
 const overlay=L.layerGroup();
 const credit='<a href="https://openfreemap.org/">OpenFreeMap</a> © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
 const key='castory-place-names';
 const ranks=['state','province','city','town','village','suburb','neighbourhood','hamlet','quarter','island'];
 const style={pane:'placeNames',interactive:false};
 let generation=0,timer;
 try{checkbox.checked=localStorage.getItem(key)!=='off'}catch{}
 function schedule(){
  const id=++generation;
  clearTimeout(timer);
  if(!checkbox.checked){
   overlay.clearLayers();
   if(map.hasLayer(overlay)){overlay.remove();map.attributionControl.removeAttribution(credit)}
   return;
  }
  if(!map.hasLayer(overlay)){overlay.addTo(map);map.attributionControl.addAttribution(credit)}
  timer=setTimeout(()=>draw(id),150);
 }
 async function draw(id){
  const zoom=map.getZoom(),z=Math.min(14,zoom);
  const bounds=map.getBounds();
  const tileAt=ll=>map.project(ll,z).divideBy(256).floor();
  const start=tileAt(bounds.getNorthWest()),end=tileAt(bounds.getSouthEast());
  const url=await template();
  if(id!==generation)return;
  overlay.clearLayers();
  const labels=[],used=[];
  const jobs=[];
  for(let x=start.x;x<=end.x;x++)for(let y=start.y;y<=end.y;y++){
   if(y<0||y>=2**z)continue;
   const tile={x:((x%2**z)+2**z)%2**z,y,z};
   jobs.push(cached(urlFor(url,tile),OM).then(({boundary,place})=>{
    if(id!==generation)return;
    const project=(a,b,extent)=>map.unproject([(x+a/extent)*256,(y+b/extent)*256],z);
    const lines=[];
    for(const {props,type,g} of boundary?.features||[]){
     if(type!==2||Number(props.admin_level)!==4||Number(props.maritime)===1)continue;
     let line;
     geometry(g,(a,b,move)=>{
      if(move){line=[];lines.push(line)}
      line.push(project(a,b,boundary.extent));
     });
    }
    if(lines.length){
     L.polyline(lines,{...style,color:'#322c41',weight:4,opacity:.8}).addTo(overlay);
     L.polyline(lines,{...style,color:'#ffe397',weight:2,dashArray:'9 5'}).addTo(overlay);
    }
    for(const {props,type,g} of place?.features||[]){
     const rank=ranks.indexOf(props.class);
     const text=props['name:ja']||props['name:nonlatin']||props.name;
     if(type!==1||!text||rank<0||rank>(zoom<7?2:zoom<10?3:zoom<12?4:9))continue;
     geometry(g,(a,b)=>{
      const ll=project(a,b,place.extent);
      if(bounds.contains(ll))labels.push({text,rank,ll});
     });
    }
   }));
  }
  await Promise.allSettled(jobs);
  if(id!==generation)return;
  for(const {text,rank,ll} of labels.sort((a,b)=>a.rank-b.rank||a.ll.lat-b.ll.lat)){
   const {x,y}=map.latLngToContainerPoint(ll),r=text.length*8+5;
   if(used.some(p=>Math.abs(p.x-x)<p.r+r&&Math.abs(p.y-y)<25))continue;
   used.push({x,y,r});
   const span=document.createElement('span');
   span.textContent=text;
   const icon=L.divIcon({className:'place-caption'+(rank<2?' pref-name':''),html:span,iconSize:[r*2,24]});
   L.marker(ll,{...style,icon,keyboard:false}).addTo(overlay);
  }
 }
 checkbox.addEventListener('change',()=>{
  try{localStorage.setItem(key,checkbox.checked?'on':'off')}catch{}
  schedule();
 });
 map.on('moveend',schedule);
 schedule();
}
const api={mountContext,createLayer,decode,OM,GS,location};if(typeof module==='object'&&module.exports)module.exports=api;else root.CastorySimpleMap=api;
})(typeof window!=='undefined'?window:globalThis);
