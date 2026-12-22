const assert=require('node:assert/strict'), wind=require('./public/wind.js');
assert.deepEqual(wind.HOURS,[0,1,2,3,5,10]);
assert.equal(wind.toward(0),180);assert.equal(wind.toward(90),270);
assert.equal(wind.toward(270),90);assert.equal(wind.direction(359),'北');
assert.equal(wind.direction(225),'南西');assert.equal(wind.direction(22.5),'北北東');
assert.deepEqual([0,1.99,2,3.99,4,5.99,6,9.99,10,15].map(wind.category),[0,0,1,1,2,2,3,3,4,4]);
const now=Date.parse('2026-12-22T14:25:00Z');
assert.equal(wind.forecastTime(10,now),Date.parse('2026-12-23T00:00:00Z')/1000);
assert.equal(wind.snap(34.659,135.021).key,'34.65,135.00');
const point={hourly:{time:[50,100],wind_speed_10m:[1.2,2.8],wind_direction_10m:[360,135],wind_gusts_10m:[null,4]}};
assert.deepEqual(wind.readAt(point,100),{speed:2.8,dir:135,gust:4,time:100});assert.equal(wind.readAt(point,200),null);
assert.deepEqual(wind.readAt(point,50),{speed:1.2,dir:0,gust:null,time:50});
function mockMap(w,h,swLat,swLon,neLat,neLon){return {getSize:()=>({x:w,y:h}),getBounds:()=>({getNorth:()=>neLat,getSouth:()=>swLat,getEast:()=>neLon,getWest:()=>swLon}),getCenter:()=>({lat:(swLat+neLat)/2,lng:(swLon+neLon)/2}),containerPointToLatLng:([x,y])=>({lat:neLat-y/h*(neLat-swLat),lng:swLon+x/w*(neLon-swLon)})}}
const wide=wind.grid(mockMap(1300,600,24,122,47,147));assert(wide.length>1&&wide.length<=13);assert(wide[0].center);
assert.equal(new Set(wide.map(x=>x.key)).size,wide.length);
const zoom=wind.grid(mockMap(390,550,34.64,135.01,34.65,135.02));assert.equal(zoom.length,1);
const req=new URL(wind.urlFor(wide));assert.equal(req.searchParams.get('wind_speed_unit'),'ms');assert.equal(req.searchParams.get('latitude').split(',').length,wide.length);
console.log('PASS: forecast hours/date boundary, wind-from/to orientation, speed colours, hourly data, zoomed grid and batched API URL');
