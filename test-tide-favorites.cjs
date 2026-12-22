const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),zlib=require('node:zlib');
const index=JSON.parse(fs.readFileSync('public/tide-data/index.json','utf8'));
const fixture=(key,name,code)=>({key,name,lat:index.stations[code].lat,lon:index.stations[code].lon,prefecture:'テスト県'});
const os=fixture('fishing:test-os','大阪の釣り場','OS'),ak=fixture('personal:test-ak','明石のマイ地点','AK'),ito=fixture('fishing:test-ito','伊東の釣り場','Z3');
class Node {
 constructor(){this.childNodes=[];this.value='';this.textContent='';this.hidden=false;this.disabled=false;this.classList={contains:()=>true}}
 append(...nodes){this.childNodes.push(...nodes)}
 replaceChildren(...nodes){this.childNodes=nodes;if(nodes[0]&&'value' in nodes[0])this.value=nodes[0].value}
 setAttribute(k,v){this[k]=v}
 addEventListener(){}
}
class Option{constructor(text,value){this.textContent=text;this.value=value}}
class TestDate extends Date{constructor(...args){super(...(args.length?args:['2026-12-23T03:00:00Z']))}static now(){return Date.parse('2026-12-23T03:00:00Z')}}
function make(saved={},initial=[os,ak,ito]){
 const nodes=new Map(),data=new Map(Object.entries(saved));let favorites=initial,success,error;
 const $=id=>{if(!nodes.has(id))nodes.set(id,new Node);return nodes.get(id)};
 const localStorage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
 const f={read:()=>favorites,locality:p=>p.prefecture||''};
 const ctx=vm.createContext({console,Date:TestDate,Intl,Option,TextDecoder,localStorage,document:{getElementById:$,createElement:()=>new Node,createElementNS:()=>new Node},navigator:{geolocation:{getCurrentPosition(s,e){success=s;error=e}}},fetch:async path=>{
  if(path.endsWith('index.json'))return {ok:true,json:async()=>index};
  const buf=zlib.gunzipSync(fs.readFileSync('public/'+path.replace(/^\.\//,'')));
  return {ok:true,arrayBuffer:async()=>buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength)};
 },window:{CastoryFavorites:f}});
 vm.runInContext(fs.readFileSync('public/tide.js','utf8'),ctx);
 const tide=ctx.window.CastoryTide;
 return {tide,$,data,setFavorites:v=>favorites=v,gps:(lat,lon)=>success?.({coords:{latitude:lat,longitude:lon}}),gpsError:()=>error?.(),setFavorite:key=>{$('tideFavorite').value=key;$('tideFavorite').onchange()},setStation:code=>{$('tideStation').value=code;$('tideStation').onchange()},date:day=>{$('tideDate').value=day;$('tideDate').onchange()}};
}
const tick=()=>new Promise(r=>setImmediate(r));
(async()=>{
 const a=make();await a.tide.open();await tick();
 assert.deepEqual(a.$('tideFavorite').childNodes.map(o=>o.value),['',os.key,ak.key,ito.key]);
 assert.equal(a.$('tideFavorite').disabled,false);
 a.setFavorite(ak.key); // Actual station coordinates, exact source table.
 a.gps(os.lat,os.lon);await tick();
 assert.equal(a.$('tideStation').value,'AK');assert.equal(a.$('tideFavorite').value,ak.key);
 assert.equal(a.data.get('castory-tide-favorite'),ak.key);assert.match(a.$('tideStationNote').textContent,/明石のマイ地点 → 明石（直線距離 約0.0km）/);
 assert.match(a.$('tideChartTitle').textContent,/明石/);assert.equal(a.$('tideHourList').childNodes.length,24);assert(a.$('tideHigh').childNodes.length);assert(a.$('tideLow').childNodes.length);
 a.setFavorite(ito.key);await tick();assert.equal(a.$('tideStation').value,'Z3');assert.match(a.$('tideChartTitle').textContent,/伊東/);
 a.date('2027-01-01');await tick();assert.match(a.$('tideChartTitle').textContent,/伊東　01\/01/);assert.equal(a.$('tideFavorite').value,ito.key);
 const b=make(Object.fromEntries(a.data));await b.tide.open();await tick();assert.equal(b.$('tideFavorite').value,ito.key);assert.equal(b.$('tideStation').value,'Z3');
 b.setStation('OS');await tick();assert.equal(b.$('tideFavorite').value,'');assert.equal(b.data.has('castory-tide-favorite'),false);
 b.setFavorite(ak.key);b.tide.forPoint(ito.lat,ito.lon,'地図の選択地点');await tick();assert.equal(b.$('tideFavorite').value,'');assert.equal(b.$('tideStation').value,'Z3');
 b.setFavorite(ak.key);b.$('tideNearest').onclick();b.gps(os.lat,os.lon);await tick();assert.equal(b.$('tideFavorite').value,'');assert.equal(b.$('tideStation').value,'OS');
 b.setFavorite(ak.key);b.setFavorites([os,{...ak,lat:ito.lat,lon:ito.lon,name:'編集した地点'}]);b.tide.refreshFavorites();await tick();assert.equal(b.$('tideStation').value,'Z3');assert.match(b.$('tideStationNote').textContent,/編集した地点/);
 b.setFavorites([os]);b.tide.refreshFavorites();await tick();assert.equal(b.$('tideFavorite').value,'');assert.equal(b.data.has('castory-tide-favorite'),false);
 b.setFavorites([]);b.tide.refreshFavorites();assert(b.$('tideFavorite').disabled);assert.match(b.$('tideFavorite').childNodes[0].textContent,/未登録/);
 b.setFavorites([ito]);await b.tide.open();await tick();assert.equal(b.$('tideFavorite').disabled,false);assert.equal(b.$('tideFavorite').childNodes[1].value,ito.key);
 console.log('PASS: stored fishing/personal favorites; real 2026/2027 tide tables; GPS race guard; station/point/current-location override; persisted favorite; add/edit/remove and empty state');
})().catch(e=>{console.error(e);process.exit(1)});
