const assert=require('node:assert/strict'),fs=require('node:fs'),zlib=require('node:zlib'),path=require('node:path');
const D=require('./public/hybrid-depth.js');
const bounds=(w,e,s,n)=>({getWest:()=>w,getEast:()=>e,getSouth:()=>s,getNorth:()=>n});
const b=D.boundsFor(bounds(136.95,137.02,34.65,34.75));assert.ok(b&&b.w<136.95&&b.e>137.02);assert.equal(D.boundsFor(bounds(120,150,25,45)),null);
const parts=D.visibleParts([[34,135],[34,136],[34,137],[34,138]],{w:135.7,e:136.3,s:33.9,n:34.1});assert.equal(parts.length,1);assert.equal(parts[0].length,3);
const html=fs.readFileSync(path.join(__dirname,'public/fishing-map.html'),'utf8');assert.ok(html.includes('CastoryHybridDepth'));assert.ok(!html.includes('id="depthSource"')&&!html.includes('receiveDepthCell'));assert.ok(html.includes('smoothFactor:0'));
console.log('PASS: one source UI; viewport clipping preserves contour geometry');
const dir=path.join(__dirname,'public/hybrid-depth');
if(!fs.existsSync(path.join(dir,'index.json'))){if(process.argv.includes('--require-data'))throw Error('Missing data');process.exit(0)}
const j=JSON.parse(fs.readFileSync(path.join(dir,'index.json'),'utf8'));assert.equal(j.pilot,false);assert.equal(j.coverage.length,918);assert.equal(new Set(j.coverage).size,918);assert.equal(j.seamIssues,0);assert.ok(j.seamChecks>100);assert.ok(j.noaaSources.length===9&&j.gsjTileCount>10&&j.gsjRefinedCells>10&&j.legacyComparison.cells>60);
const total=Object.fromEntries(D.LEVELS.map(v=>[v,0]));let vertices=0;const by=new Map();
for(const name of new Set(Object.values(j.index))){const a=zlib.gunzipSync(fs.readFileSync(path.join(dir,name)));const cells=D.decodePack(a.buffer.slice(a.byteOffset,a.byteOffset+a.byteLength));for(const [k,c] of Object.entries(cells)){assert.equal(j.index[k],name);assert.ok(!by.has(k));by.set(k,true);const [x,y]=k.split('_').map(Number);for(const d of D.LEVELS){total[d]+=c[d].length;for(const line of c[d]){vertices+=line.length;for(let i=0;i<line.length;i++){const [lat,lon]=line[i];assert.ok(lat>=y-1e-6&&lat<=y+1+1e-6&&lon>=x-1e-6&&lon<=x+1+1e-6,k);if(i)assert.ok(line[i-1][0]!==lat||line[i-1][1]!==lon,'duplicate '+k);if(i>1)assert.ok(line[i-2][0]!==lat||line[i-2][1]!==lon,'backtrack '+k)}}}}}
assert.deepEqual(total,j.counts);assert.equal(by.size,Object.keys(j.index).length);
for(const k of ['136_34','135_34','134_34','133_35','132_33','130_33','129_32','127_26','141_43','142_45','139_37'])assert.ok(by.has(k),'Coverage '+k);
console.log('PASS: national data packs decoded; vertices',vertices,'contour counts',total,'coverage',by.size,'refined coastal cells',j.gsjRefinedCells);
