/* NOAA NCEI ETOPO 2022 15 arc-second grid. User-selected reference contours.
   All depths are extracted from the same piecewise-linear surface. */
(function(root){
'use strict';
const LEVELS=[10,20,50,100], STEP=1/240, MAX_CELLS=72000;
const SOURCE='NOAA NCEI ETOPO 2022（15秒格子・加工）';
const ENDPOINTS=['https://oceanwatch.pifsc.noaa.gov/erddap/griddap/ETOPO_2022_v1_15s.json','https://coastwatch.pfeg.noaa.gov/erddap/griddap/ETOPO_2022_v1_15s.json'];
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
async function fetchContours(b,signal){
 let error;
 for(const endpoint of ENDPOINTS){
  if(signal?.aborted)throw Error('中断');
  const ctl=new AbortController(),abort=()=>ctl.abort();signal?.addEventListener('abort',abort,{once:true});const timeout=setTimeout(abort,10000);
  try{const r=await fetch(urlFor(endpoint,b),{signal:ctl.signal,cache:'default'});if(!r.ok)throw Error('HTTP '+r.status);const g=parseGrid(await r.json());return contours(g)}
  catch(e){error=e;if(signal?.aborted)throw e}
  finally{clearTimeout(timeout);signal?.removeEventListener('abort',abort)}
 }
 throw error||Error('水深線取得失敗');
}
const api={LEVELS,STEP,SOURCE,boundsFor,urlFor,parseGrid,triangle,contours,fetchContours};
if(typeof module==='object'&&module.exports)module.exports=api;else root.CastoryUnifiedDepth=api;
})(typeof window!=='undefined'?window:globalThis);
