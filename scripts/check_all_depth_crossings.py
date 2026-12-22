"""Exhaustive cross-level intersection check for all published cells (GEOS)."""
import json,gzip,sys,time
from pathlib import Path
from osgeo import ogr
from check_hybrid_geometry import read
folder=Path(sys.argv[1] if len(sys.argv)>1 else 'public/hybrid-depth');idx=json.loads((folder/'index.json').read_text());checked=0;bad=[];cells=0;t=time.monotonic()
for i,p in enumerate(sorted(set(idx['index'].values())),1):
 for key,ls in read(gzip.decompress((folder/p).read_bytes())).items():
  multi={}
  for d,lines in ls.items():
   if not lines:continue
   m=ogr.Geometry(ogr.wkbMultiLineString)
   for pts in lines:
    l=ogr.Geometry(ogr.wkbLineString)
    for x,y in pts:l.AddPoint_2D(x,y)
    m.AddGeometry(l)
   multi[d]=m
  for d,g in multi.items():
   for e,h in multi.items():
    if e<=d:continue
    checked+=1
    if g.Intersects(h):
     # Record exact intersection coordinates to diagnose possible rounding artifacts.
     inter=g.Intersection(h);bad.append((key,d,e,inter.ExportToWkt()[:180] if inter else ''))
  cells+=1
 if i%20==0:print('Checked',i,'packs',cells,'cells',checked,'pairs; issues',len(bad),'elapsed',round(time.monotonic()-t,1),flush=True)
print('Nationwide intersections:',len(bad),'of',checked,'pairs in',cells,'cells. Examples:',bad[:10],flush=True)
if bad:sys.exit(1)
