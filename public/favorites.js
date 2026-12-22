/* Device-local starred fishing spots, independent of personal pin data. */
(function(root){
'use strict';
const KEY='castory-fishing-favorites';
const str=(v,n=120)=>String(v??'').trim().slice(0,n);
const keyFor=p=>str(p?.spotKey||p?.key||(p?.id?'fishing:'+p.id:''),300);
const safeUrl=v=>{try{const u=new URL(v);return u.protocol==='https:'||u.protocol==='http:'?u.href:''}catch{return ''}};
function normalize(p){
 if(!p||typeof p!=='object')return null;
 const key=keyFor(p),name=str(p.name),lat=p.lat,lon=p.lon;
 if(!/^(fishing|personal):.{1,290}$/.test(key)||!name||!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>85||Math.abs(lon)>180)return null;
 const personal=key.startsWith('personal:');
 const obj={key,spotKey:key,id:key.slice(key.indexOf(':')+1),name,lat,lon,personal,kind:personal?'personal':str(p.kind,40),status:['prohibited','restricted','unknown'].includes(p.status)?p.status:'unknown',coordinateStatus:p.coordinateStatus==='verified'?'verified':'pending',prefecture:str(p.prefecture,50),municipality:str(p.municipality,100),municipalityCandidate:str(p.municipalityCandidate,100),note:str(p.note,500),aliases:Array.isArray(p.aliases)?p.aliases.slice(0,15).map(a=>str(a)).filter(Boolean):[],url:safeUrl(p.url),anglers:safeUrl(p.anglers),color:/^#[0-9a-f]{6}$/i.test(p.color)?p.color:'#e4ab35',addedAt:typeof p.addedAt==='number'&&Number.isFinite(p.addedAt)?p.addedAt:Date.now()};
 return obj;
}
function normalizeList(rows){const m=new Map();if(Array.isArray(rows))for(const p of rows.slice(0,10000)){const f=normalize(p);if(f&&!m.has(f.key))m.set(f.key,f)}return [...m.values()].sort((a,b)=>b.addedAt-a.addedAt)}
function read(storage){try{return normalizeList(JSON.parse((storage||localStorage).getItem(KEY)||'[]'))}catch{return []}}
function write(rows,storage){const next=normalizeList(rows);(storage||localStorage).setItem(KEY,JSON.stringify(next));return next}
function toggle(p,storage){const f=normalize(p);if(!f)throw Error('地点を登録できません');const list=read(storage);if(list.some(x=>x.key===f.key))return{list:write(list.filter(x=>x.key!==f.key),storage),starred:false};return{list:write([f,...list],storage),starred:true}}
function remove(key,storage){return write(read(storage).filter(f=>f.key!==key),storage)}
function syncPersonal(p,storage){const list=read(storage),key='personal:'+p.id,old=list.find(f=>f.key===key);if(!old)return list;return write(list.map(f=>f.key===key?{...p,spotKey:key,addedAt:old.addedAt}:f),storage)}
function merge(current,incoming){const m=new Map(normalizeList(current).map(f=>[f.key,f]));let added=0;for(const f of normalizeList(incoming)){if(!m.has(f.key)){m.set(f.key,f);added++}}return {list:normalizeList([...m.values()]),added}}
function label(f){return f.personal?'マイ地点':f.status==='prohibited'?'釣り禁止の案内あり':f.status==='restricted'?'一部・釣法等の規制あり':f.kind==='coastal'||f.kind==='portcandidate'?'参考地点・釣り可否未確認':'釣り可否は現地確認'}
function locality(p){return (p.prefecture||'')+(p.municipality||p.municipalityCandidate||'')}
const api={KEY,keyFor,normalize,normalizeList,read,write,toggle,remove,syncPersonal,merge,label,locality};
if(typeof module==='object'&&module.exports)module.exports=api;else root.CastoryFavorites=api;
})(typeof window!=='undefined'?window:globalThis);
