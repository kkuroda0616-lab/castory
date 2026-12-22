"""Verify real contour topology at representative Japanese ports and islands."""
import argparse,gzip,json,struct,collections
from pathlib import Path
from osgeo import ogr

def read(data):
 pos=0
 def get(fmt):
  nonlocal pos
  r=struct.unpack_from('<'+fmt,data,pos);pos+=struct.calcsize('<'+fmt);return r
 out={}
 for _ in range(get('H')[0]):
  x,y=get('HH');ls={}
  for d in (10,20,50,100):
   lines=[]
   for i in range(get('I')[0]):
    count,a,b=get('Iii');line=[(b/1e6,a/1e6)]
    for i in range(count-1):dy,dx=get('hh');a+=dy;b+=dx;line.append((b/1e6,a/1e6))
    lines.append(line)
   ls[d]=lines
  out[f'{x}_{y}']=ls
 assert pos==len(data);return out

def geom(lines,w,s,e,n):
 m=ogr.Geometry(ogr.wkbMultiLineString)
 for line in lines:
  part=[]
  for a,b in zip(line,line[1:]):
   if max(a[0],b[0])>=w and min(a[0],b[0])<=e and max(a[1],b[1])>=s and min(a[1],b[1])<=n:
    if not part:part.append(a)
    part.append(b)
   elif part:
    l=ogr.Geometry(ogr.wkbLineString)
    for x,y in part:l.AddPoint_2D(x,y)
    m.AddGeometry(l);part=[]
  if part:
   l=ogr.Geometry(ogr.wkbLineString)
   for x,y in part:l.AddPoint_2D(x,y)
   m.AddGeometry(l)
 return m

def main():
 ap=argparse.ArgumentParser();ap.add_argument('--dir',type=Path,default=Path('public/hybrid-depth'));a=ap.parse_args();idx=json.loads((a.dir/'index.json').read_text());cache={};places=[('Morozaki',34.697789,136.975798),('Akashi',34.639191,134.990356),('Shimizu',35.016,138.498),('Tsuruga',35.685997,136.056132),('Matsue',35.463444,133.048685),('Niigata',37.959365,139.072805),('Otaru',43.204417,141.024203),('Kushiro',42.980097,144.327448),('Miyako',39.622102,141.973783),('Naha',26.244217,127.661156),('Kagoshima',31.520176,130.55286),('Nagasaki',32.715413,129.803957),('Wakayama',34.170979,135.121245),('Sakai',34.545948,135.369566),('Ishinomaki',38.399601,141.278501)]
 import math
 checks=0;nonempty=0
 for name,lat,lon in places:
  w,e=lon-.06,lon+.06;s,n=lat-.06,lat+.06;lines=collections.defaultdict(list)
  for x in range(math.floor(w),math.floor(e)+1):
   for y in range(math.floor(s),math.floor(n)+1):
    k=f'{x}_{y}';p=idx['index'].get(k)
    if not p:continue
    if p not in cache:cache[p]=read(gzip.decompress((a.dir/p).read_bytes()))
    for d,v in cache[p][k].items():lines[d].extend(v)
  geoms={d:geom(lines[d],w,s,e,n) for d in (10,20,50,100)};num={d:g.GetGeometryCount() for d,g in geoms.items()};nonempty+=bool(sum(num.values()))
  for d,g in geoms.items():
   for e,h in geoms.items():
    if d>=e or g.IsEmpty() or h.IsEmpty():continue
    checks+=1;assert not g.Intersects(h),(name,d,e)
  print(name,num,flush=True)
 assert nonempty>=13 and checks>=20,(nonempty,checks)
 print('PASS: no inter-depth crossings in',nonempty,'of',len(places),'port windows;',checks,'comparisons',flush=True)
if __name__=='__main__':main()
