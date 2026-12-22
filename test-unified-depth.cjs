const assert=require('node:assert/strict');
const D=require('./public/unified-depth.js');
const s=D.STEP;
const obj={table:{columnNames:['latitude','longitude','z'],rows:[[34,135,0],[34,135+s,-30],[34+s,135,0],[34+s,135+s,-30]]}};
const g=D.parseGrid(obj),l=D.contours(g);
assert.equal(l[10].length,2);assert.equal(l[20].length,2);assert.equal(l[50].length,0);
for(const p of l[10].flat())assert.ok(Math.abs(p[1]-(135+s/3))<1e-9);
for(const p of l[20].flat())assert.ok(Math.abs(p[1]-(135+s*2/3))<1e-9);
assert.throws(()=>D.parseGrid({table:{columnNames:obj.table.columnNames,rows:[...obj.table.rows.slice(0,3),obj.table.rows[0]]}}));
const bounds=(w,e,s,n)=>({getWest:()=>w,getEast:()=>e,getSouth:()=>s,getNorth:()=>n});
const b=D.boundsFor(bounds(135.001,135.04,34.6,34.7));
assert.ok(b&&b.w<135.001&&b.e>135.04);
assert.equal(D.boundsFor(bounds(130,140,30,40)),null);
assert.ok(D.urlFor('https://api.example/grid.json',b).includes('?z%5B('));
console.log('PASS: same-grid contour extraction, known 10/20m crossing positions, invalid grid rejection, bounded requests');
const fs=require('node:fs'),zlib=require('node:zlib'),path=require('node:path');
const dataDir=path.join(__dirname,'public/etopo');
if(fs.existsSync(path.join(dataDir,'index.json'))){
 const idx=JSON.parse(fs.readFileSync(path.join(dataDir,'index.json'),'utf8')),counts=Object.fromEntries(D.LEVELS.map(d=>[d,0]));
 assert.equal(idx.sources.length,6);
 const packs=new Map();
 for(const name of new Set(Object.values(idx.index))){
  const b=zlib.gunzipSync(fs.readFileSync(path.join(dataDir,name)));
  packs.set(name,D.decodePack(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)));
 }
 for(const [k,name] of Object.entries(idx.index)){
  const cell=packs.get(name)[k];assert.ok(cell,k);
  const [x,y]=k.split('_').map(Number);
  for(const d of D.LEVELS){counts[d]+=cell[d].length;for(const line of cell[d])for(const [lat,lon] of line)assert.ok(lat>=y-.000001&&lat<=y+1.005&&lon>=x-.000001&&lon<=x+1.005,k)}
 }
 assert.deepEqual(counts,idx.counts);
 for(const k of ['135_34','134_34','132_33','130_33','136_34','127_26','141_43','142_45'])assert.ok(idx.index[k],k);
 console.log('PASS: all published packs decoded, all polyline counts and western Japan/other regional coverage verified:',counts);
}
