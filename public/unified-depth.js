/* NOAA NCEI ETOPO 2022 15 arc-second grid. User-selected reference contours.
   All depths are extracted from the same piecewise-linear surface. */
(function(root){
'use strict';
const LEVELS=[10,20,50,100], STEP=1/240, MAX_CELLS=72000;
const SOURCE='NOAA NCEI ETOPO 2022（15秒格子・加工）';
const DATA='./etopo/';let indexPromise=null;const packs=new Map();
function boundsFor(b){
 const west=b.getWest(),east=b.getEast(),south=b.getSouth(),north=b.getNorth();
 if(![west,east,south,north].every(Number.isFinite)||west<-180||east>180||south<-89||north>89||east<=west||north<=south)return null;
 // Quarter-degree aligned bounds and one grid-cell overlap for the edges.
 const q=.25,pad=STEP;
 const w=Math.floor(west/q)*q-pad,e=Math.ceil(east/q)*q+pad,s=Math.floor(south/q)*q-pad,n=Math.ceil(north/q)*q+pad;
 if((Math.ceil((e-w)/STEP)+2)*(Math.ceil((n-s)/STEP)+2)>MAX_CELLS)return null;
 return {w,e,s,n,key:[w,e,s,n].map(v=>v.toFixed(6)).join(',')};
}
function urlFor(base,b){
 const fmt=x=>x.toFixed(6);
 return base+'?z%5B('+fmt(b.s)+'):1:('+fmt(b.n)+')%5D%5B('+fmt(b.w)+'):1:('+fmt(b.e)+')%5D';
}
function parseGrid(obj){
 const table=obj?.table,cols=table?.columnNames,rows=table?.rows;
 if(!Array.isArray(cols)||!Array.isArray(rows)||rows.length<4||rows.length>MAX_CELLS+1500)throw Error('水深格子の形式が異なります');
 const yi=cols.indexOf('latitude'),xi=cols.indexOf('longitude'),zi=cols.indexOf('z');
 if(yi<0||xi<0||zi<0)throw Error('水深格子の項目がありません');
 const ys=[...new Set(rows.map(r=>Number(r[yi])))].sort((a,b)=>a-b),xs=[...new Set(rows.map(r=>Number(r[xi])))].sort((a,b)=>a-b);
 if(xs.length<2||ys.length<2||xs.length*ys.length!==rows.length||!xs.every(Number.isFinite)||!ys.every(Number.isFinite))throw Error('水深格子の点数が不正です');
 for(const arr of [xs,ys])for(let i=1;i<arr.length;i++)if(Math.abs(arr[i]-arr[i-1]-STEP)>0.00002)throw Error('水深格子の間隔が不正です');
 const xm=new Map(xs.map((x,i)=>[x,i])),ym=new Map(ys.map((y,i)=>[y,i])),zs=new Float64Array(xs.length*ys.length).fill(NaN),seen=new Uint8Array(zs.length);
 for(const row of rows){const i=ym.get(Number(row[yi]))*xs.length+xm.get(Number(row[xi]));if(seen[i])throw Error('水深格子に重複があります');seen[i]=1;const z=row[zi];zs[i]=z===null||z===''||!Number.isFinite(Number(z))?NaN:Number(z)}
 return {xs,ys,zs};
}
function triangle(a,b,c,target){
 // Use a half-open crossing rule to avoid duplicate vertex intersections.
 const pts=[a,b,c],out=[];
 for(let i=0;i<3;i++){const p=pts[i],q=pts[(i+1)%3];if((p[2]<target)===(q[2]<target))continue;const t=(target-p[2])/(q[2]-p[2]);out.push([p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t])}
 if(out.length!==2||Math.hypot(out[1][0]-out[0][0],out[1][1]-out[0][1])<1e-12)return null;
 return out;
}
function contours(grid,levels=LEVELS){
 const {xs,ys,zs}=grid,w=xs.length,h=ys.length,lines=Object.fromEntries(levels.map(d=>[d,[]]));
 for(let j=0;j<h-1;j++)for(let i=0;i<w-1;i++){
  const a=[ys[j],xs[i],zs[j*w+i]],b=[ys[j],xs[i+1],zs[j*w+i+1]],c=[ys[j+1],xs[i+1],zs[(j+1)*w+i+1]],d=[ys[j+1],xs[i],zs[(j+1)*w+i]];
  for(const tri of [[a,b,c],[a,c,d]]){
   if(tri.some(p=>!Number.isFinite(p[2])))continue;
   const lo=Math.min(...tri.map(p=>p[2])),hi=Math.max(...tri.map(p=>p[2]));
   for(const level of levels){if(-level>hi||-level<=lo)continue;const line=triangle(...tri,-level);if(line)lines[level].push(line)}
  }
 }
 return lines;
}
function decodePack(buffer){
 const v=new DataView(buffer);let i=0;
 function read(method,bytes){if(i+bytes>v.byteLength)throw Error('水深パック欠損');const n=v[method](i,true);i+=bytes;return n}
 const u16=()=>read('getUint16',2),u32=()=>read('getUint32',4),s32=()=>read('getInt32',4),s16=()=>read('getInt16',2);
 const cells={},count=u16();if(count>100)throw Error('水深区画数不正');
 for(let c=0;c<count;c++){
  const x=u16(),y=u16(),key=x+'_'+y,levels={};if(cells[key])throw Error('重複区画');
  for(const level of LEVELS){
   const total=u32();if(total>50000)throw Error('水深線数不正');
   const paths=[];
   for(let n=0;n<total;n++){
    const length=u32();if(length<2||length>1000000)throw Error('水深線長不正');
    let lat=s32(),lon=s32();const line=[[lat/1e6,lon/1e6]];
    for(let j=1;j<length;j++){lat+=s16();lon+=s16();line.push([lat/1e6,lon/1e6])}
    paths.push(line)
   }
   levels[level]=paths
  }
  cells[key]=levels
 }
 if(i!==v.byteLength)throw Error('水深パックのサイズ不正');return cells;
}
async function loadIndex(){
 if(!indexPromise)indexPromise=fetch(DATA+'index.json').then(r=>{if(!r.ok)throw Error('水深索引 HTTP '+r.status);return r.json()}).then(index=>{
  if(index.format!=='delta-int32-first-int16-rest-le'||!Array.isArray(index.coverage)||index.sources?.length!==6)throw Error('水深索引不正');
  return {...index,coverageSet:new Set(index.coverage)}
 }).catch(e=>{indexPromise=null;throw e});
 return indexPromise;
}
async function loadPack(name,signal){
 if(!/^pack-\d+-\d+-\d+\.bin\.gz$/.test(name))throw Error('無効な水深パック');
 if(packs.has(name))return packs.get(name);
 const response=await fetch(DATA+name,{signal});if(!response.ok)throw Error('水深パック HTTP '+response.status);
 let bytes=await response.arrayBuffer();const header=new Uint8Array(bytes,0,Math.min(2,bytes.byteLength));
 if(header[0]===31&&header[1]===139){
  if(typeof DecompressionStream!=='function')throw Error('このブラウザは圧縮水深データに未対応です');
  bytes=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
 }
 const decoded=decodePack(bytes);packs.set(name,decoded);
 if(packs.size>16)packs.delete(packs.keys().next().value);
 return decoded;
}
async function fetchContours(b,signal){
 const index=await loadIndex();if(signal?.aborted)throw Error('中断');
 const keys=[];for(let x=Math.floor(b.w-STEP);x<=Math.floor(b.e);x++)for(let y=Math.floor(b.s-STEP);y<=Math.floor(b.n);y++)keys.push(x+'_'+y);
 const covered=keys.filter(k=>index.coverageSet.has(k)),needed=covered.filter(k=>index.index[k]);
 const packNames=[...new Set(needed.map(k=>index.index[k]))];
 const values=await Promise.all(packNames.map(async name=>[name,await loadPack(name,signal)])),byName=new Map(values);
 const lines=Object.fromEntries(LEVELS.map(d=>[d,[]]));
 for(const key of needed){
  const cell=byName.get(index.index[key])?.[key];if(!cell)throw Error('水深パックの区画欠損');
  for(const level of LEVELS)lines[level].push(...cell[level])
 }
 lines.covered=covered.length;lines.total=keys.length;return lines;
}
const api={LEVELS,STEP,SOURCE,boundsFor,urlFor,parseGrid,triangle,contours,decodePack,fetchContours};
if(typeof module==='object'&&module.exports)module.exports=api;else root.CastoryUnifiedDepth=api;
})(typeof window!=='undefined'?window:globalThis);
