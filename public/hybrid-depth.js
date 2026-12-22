/* CASTORY: one precomputed national scalar model, no depth-source switch.
   All contours use one shared surface; see data provenance in map help. */
(function(root){'use strict';
 const LEVELS=[10,20,50,100],STEP=1/1800,DATA='./hybrid-depth/',SOURCE='統合地形モデル（参考等深線）';
 const packs=new Map();let indexPromise=null;
 function boundsFor(b){
  const w=b.getWest(),e=b.getEast(),s=b.getSouth(),n=b.getNorth();
  if(![w,e,s,n].every(Number.isFinite)||w<-180||e>180||s<-90||n>90||e<=w||n<=s)return null;
  const snap=.125,west=Math.floor(w/snap)*snap-STEP,east=Math.ceil(e/snap)*snap+STEP,south=Math.floor(s/snap)*snap-STEP,north=Math.ceil(n/snap)*snap+STEP;
  if((Math.floor(east)-Math.floor(west)+1)*(Math.floor(north)-Math.floor(south)+1)>16)return null;
  return {w:west,e:east,s:south,n:north,key:[west,east,south,north].map(v=>v.toFixed(6)).join(',')};
 }
 function decodePack(buffer){
  const v=new DataView(buffer);let i=0;
  function read(method,size){if(i+size>v.byteLength)throw Error('水深パック欠損');const n=v[method](i,true);i+=size;return n}
  const u16=()=>read('getUint16',2),u32=()=>read('getUint32',4),s32=()=>read('getInt32',4),s16=()=>read('getInt16',2);
  const cells={},count=u16();if(count>100)throw Error('水深区画数不正');
  for(let c=0;c<count;c++){
   const x=u16(),y=u16(),key=x+'_'+y,levels={};if(cells[key]||x<121||x>=155||y<20||y>=47)throw Error('区画不正');
   for(const d of LEVELS){const total=u32();if(total>100000)throw Error('水深線数不正');const paths=[];
    for(let n=0;n<total;n++){
     const length=u32();if(length<2||length>2000000)throw Error('水深線長不正');let lat=s32(),lon=s32();const line=[[lat/1e6,lon/1e6]];
     for(let j=1;j<length;j++){lat+=s16();lon+=s16();line.push([lat/1e6,lon/1e6])}
     paths.push(line);
    }levels[d]=paths;
   }cells[key]=levels;
  }if(i!==v.byteLength)throw Error('水深パックサイズ不正');return cells;
 }
 async function loadIndex(){
  if(!indexPromise)indexPromise=fetch(DATA+'index.json').then(r=>{if(!r.ok)throw Error('水深索引 HTTP '+r.status);return r.json()}).then(j=>{
   if(j.format!=='delta-int32-first-int16-rest-le'||j.pilot||j.coverage?.length!==918||j.noaaSources?.length!==9||j.gttmBytes!==5728604151||j.seamIssues!==0||j.gsjTileCount<10)throw Error('統合水深索引不正');
   return {...j,coverageSet:new Set(j.coverage)};
  }).catch(e=>{indexPromise=null;throw e});return indexPromise;
 }
 async function loadPack(name,signal){
  if(!/^pack-\d+-\d+-\d+\.bin\.gz$/.test(name))throw Error('無効な水深パック');
  if(packs.has(name)){const a=packs.get(name);packs.delete(name);packs.set(name,a);return a}
  const r=await fetch(DATA+name,{signal});if(!r.ok)throw Error('水深パック HTTP '+r.status);
  let bytes=await r.arrayBuffer();const h=new Uint8Array(bytes,0,Math.min(2,bytes.byteLength));
  if(h[0]===31&&h[1]===139){if(typeof DecompressionStream!=='function')throw Error('このブラウザは圧縮水深データに未対応です');bytes=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()}
  const a=decodePack(bytes);packs.set(name,a);while(packs.size>8)packs.delete(packs.keys().next().value);return a;
 }
 function visibleParts(line,b){
  // Keep original segment geometry, drop offscreen segments. No resmoothing,
  // no independent simplification that could move one depth across another.
  let out=[],current=[];
  for(let i=1;i<line.length;i++){
   const a=line[i-1],c=line[i],ok=Math.max(a[0],c[0])>=b.s&&Math.min(a[0],c[0])<=b.n&&Math.max(a[1],c[1])>=b.w&&Math.min(a[1],c[1])<=b.e;
   if(ok){if(!current.length)current.push(a);current.push(c)}else if(current.length){out.push(current);current=[]}
  }if(current.length)out.push(current);return out;
 }
 async function fetchContours(b,signal){
  const index=await loadIndex();if(signal?.aborted)throw Error('中断');const keys=[];
  for(let x=Math.floor(b.w);x<=Math.floor(b.e);x++)for(let y=Math.floor(b.s);y<=Math.floor(b.n);y++)keys.push(x+'_'+y);
  const covered=keys.filter(k=>index.coverageSet.has(k)),needed=covered.filter(k=>index.index[k]),names=[...new Set(needed.map(k=>index.index[k]))];
  const map=new Map(await Promise.all(names.map(async n=>[n,await loadPack(n,signal)])));const lines=Object.fromEntries(LEVELS.map(d=>[d,[]]));
  for(const k of needed){const cell=map.get(index.index[k])?.[k];if(!cell)throw Error('統合水深パック区画欠損');for(const d of LEVELS)for(const p of cell[d])lines[d].push(...visibleParts(p,b))}
  lines.covered=covered.length;lines.total=keys.length;return lines;
 }
 const api={LEVELS,STEP,SOURCE,boundsFor,decodePack,visibleParts,fetchContours};if(typeof module==='object'&&module.exports)module.exports=api;else root.CastoryHybridDepth=api;
})(typeof window!=='undefined'?window:globalThis);
