/* Spot association and year-independent calendar sorting for private records. */
const SpotCatches = (() => {
  const name = v => String(v ?? '').normalize('NFKC').replace(/\s+/g, '').toLocaleLowerCase('ja');
  const valid = p => p && Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;
  function distance(a,b) {
    const radians = n => n*Math.PI/180, dlat=radians(b.lat-a.lat), dlon=radians(b.lon-a.lon);
    const h=Math.sin(dlat/2)**2+Math.cos(radians(a.lat))*Math.cos(radians(b.lat))*Math.sin(dlon/2)**2;
    return 12742000*Math.asin(Math.min(1,Math.sqrt(h)));
  }
  function matches(r,spot) {
    if (!r || !spot) return false;
    if (r.spotKey && spot.spotKey) return r.spotKey === spot.spotKey;
    const location=name(r.location), names=[spot.name,...(Array.isArray(spot.aliases)?spot.aliases:[])].map(name).filter(Boolean);
    const hasCoords=valid(r)&&valid(spot), dist=hasCoords?distance(r,spot):Infinity;
    if (location && names.includes(location)) return !hasCoords || dist<=2000;
    return hasCoords && dist<=100;
  }
  // Leap-year anchor provides a stable calendar day index for all historical dates, including Feb 29.
  function dayIndex(value) {
    const match=/^\d{4}-(\d{2})-(\d{2})$/.exec(value||'');
    if(!match)return null;
    const m=Number(match[1])-1,d=Number(match[2]),date=new Date(Date.UTC(2000,m,d));
    if(date.getUTCMonth()!==m||date.getUTCDate()!==d)return null;
    return (date-Date.UTC(2000,0,1))/86400000;
  }
  function seasonDistance(value,today) {
    const a=dayIndex(value),b=dayIndex(today);if(a===null||b===null)return Infinity;
    const gap=Math.abs(a-b);return Math.min(gap,366-gap);
  }
  function sort(rows,mode,today) {
    if(!today){const d=new Date();today=[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')}
    const newer=(a,b)=>String((b.day||'')+(b.time||'')).localeCompare(String((a.day||'')+(a.time||'')));
    return [...rows].sort((a,b)=>mode==='season'?(seasonDistance(a.day,today)-seasonDistance(b.day,today)||newer(a,b)):newer(a,b));
  }
  return {matches,sort,seasonDistance,distance};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=SpotCatches;
