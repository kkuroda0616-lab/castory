const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync('public/fishing-map.html','utf8');
const block=(start,end)=>{const a=html.indexOf(start),b=html.indexOf(end,a+start.length);assert(a>=0&&b>a);return html.slice(a,b)};
const source=[
 block('const bases={','const group=L.layerGroup()'),
 block('let castOn=false','function locality('),
 block("document.querySelectorAll('[data-ring]').forEach", "$('jump').onclick")
].join('\n');
const select=html.match(/<select id="baseSelect"[^>]*>([\s\S]*?)<\/select>/)[1];
assert.deepEqual([...select.matchAll(/<option value="([^"]+)"/g)].map(m=>m[1]),['aerial','simple']);
const inputs=[...html.matchAll(/<input type="checkbox" data-ring="(\d+)"([^>]*)>/g)];
assert.deepEqual(inputs.map(m=>[Number(m[1]),m[2].includes('checked')]),[[25,false],[50,true],[100,true]]);
function run(saved={}){
 const data=new Map(Object.entries(saved)),layers=new Set(),handlers={},controls={},rings=[25,50,100].map(n=>({dataset:{ring:String(n)},checked:false}));
 const cls={add(){},remove(){},toggle(){}};
 const $=id=>controls[id]??=( {value:'',textContent:'',classList:cls,setAttribute(k,v){this[k]=v}});
 const toLatLng=p=>Array.isArray(p)?{lat:p[0],lng:p[1]}:p;
 const map={hasLayer:l=>layers.has(l),removeLayer:l=>layers.delete(l),getZoom:()=>17,on:(a,f)=>handlers[a]=f,getContainer:()=>({classList:cls})};
 function layer(kind,p,opt){return {kind,point:p&&toLatLng(p),radius:opt?.radius,events:{},on(a,f){this.events[a]=f;return this},addTo(){layers.add(this);return this},bringToBack(){return this},setLatLng(p){this.point=toLatLng(p);return this},getLatLng(){return this.point},setContent(v){this.content=v;return this}}}
 const L={tileLayer:()=>layer('aerial'),marker:(p,o)=>layer('center',p,o),circle:(p,o)=>layer('ring',p,o),tooltip:()=>layer('label'),divIcon:()=>null,latLng:(lat,lng)=>({lat,lng})};
 const ctx=vm.createContext({L,CastorySimpleMap:{createLayer:()=>layer('simple')},map,$,spots:[{lat:34.7,lon:136.9}],active:0,localStorage:{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)},document:{querySelectorAll:()=>rings},msg:s=>{$('mapmsg').textContent=s},clearTimeout(){},setTimeout(){},addingPoint:false,placing:false,firstLocation:true});
 vm.runInContext(source+'\nfunction placeAt(p){cast.setLatLng(p);update()}\nupdate();useBase(initialBase())',ctx);
 const show=()=>[...layers].filter(l=>l.kind==='ring').sort((a,b)=>a.radius-b.radius);
 const tap=(lat,lng)=>handlers.click({latlng:{lat,lng}});
 return {data,layers,controls,rings,ctx,show,tap,run:s=>vm.runInContext(s,ctx)};
}
const a=run({'castory-cast-radius':'25'}); // Ignore obsolete one-choice preference on migration.
assert.deepEqual(a.rings.map(x=>x.checked),[false,true,true]);
assert.deepEqual(a.show(),[]);a.tap(34,135);assert.deepEqual(a.show(),[]);
a.controls.castToggle.onclick();assert.deepEqual(a.show(),[]);
a.tap(34,135);assert.deepEqual(a.show().map(l=>l.radius),[50,100]);const before=a.show();
a.tap(35,136);assert.deepEqual(a.show(),before);assert(a.show().every(l=>l.point.lat===35&&l.point.lng===136));
assert.equal([...a.layers].filter(l=>l.kind==='center').length,1);
a.rings[0].checked=true;a.rings[0].onchange();assert.deepEqual(a.show().map(l=>l.radius),[25,50,100]);
a.rings[0].checked=false;a.rings[0].onchange();assert.deepEqual(a.show().map(l=>l.radius),[50,100]);
a.controls.castToggle.onclick();assert.deepEqual(a.show(),[]);
assert.equal(a.data.get('castory-cast-on'),'0');
const b=run({'castory-cast-on':'1','castory-cast-radii-v2':'[50,100]'});assert.deepEqual(b.show(),[]);b.tap(34,135);assert.deepEqual(b.show().map(l=>l.radius),[50,100]);
assert.equal(b.controls.baseSelect.value,'aerial');
b.controls.baseSelect.value='simple';
b.controls.baseSelect.onchange();
assert.equal(run(Object.fromEntries(b.data)).controls.baseSelect.value,'simple');
assert.equal(run({'castory-map-background':'invalid'}).controls.baseSelect.value,'aerial');
assert.deepEqual([...b.layers].filter(l=>['simple','aerial'].includes(l.kind)).map(l=>l.kind),['simple']);
b.run('useBase("aerial")');assert.deepEqual([...b.layers].filter(l=>['simple','aerial'].includes(l.kind)).map(l=>l.kind),['aerial']);
b.run('useBase("osm")');assert.equal(b.controls.baseSelect.value,'aerial');
b.run('useBase("simple");current.events.loading();current.events.tileerror();current.events.load()');assert.match(b.controls.mapmsg.textContent,/地図を取得できません/);assert.equal(b.controls.baseSelect.value,'simple');assert.deepEqual(b.show().map(l=>l.radius),[50,100]);
console.log('PASS: 50m/100m defaults; 25m optional; initial OFF; two shared-center rings move without duplicates; toggle persistence; only two exclusive backgrounds; no automatic third map');

// A missing Esri tile falls back to the geographically matching parent crop.
const env=run(),draws=[];
let image,finished=false;
env.ctx.Image=class { constructor(){image=this;this.naturalWidth=256} };
env.ctx.document.createElement=()=>({dataset:{},getContext:()=>({drawImage:(...args)=>draws.push(args.slice(1))})});
env.ctx.L.Util={template:(_,p)=>[p.z,p.x,p.y].join('/')};
const layer=env.run('bases.aerial');
const tile=layer.createTile({x:7,y:6,z:19},err=>{assert.ifError(err);finished=true});
assert.match(html,/World_Imagery.*blankTile=false/);
assert.equal(image.src,'19/7/6');
image.onerror();
image.onerror();
assert.equal(image.src,'17/1/1');
image.onload();
assert.deepEqual(draws,[[192,128,64,64,0,0,256,256]]);
assert.equal(tile.dataset.sourceZoom,17);
assert.ok(finished);
console.log('PASS: missing imagery uses the correct parent subregion');
