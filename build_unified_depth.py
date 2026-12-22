"""Build lightweight region packs from official NOAA ETOPO 2022 15-arcsec GeoTIFFs.
Run: python build_unified_depth.py /path/to/ETOPO_...tif ...
Requires pillow, numpy, contourpy. All contours extracted from one geographic grid,
using a common piecewise-linear triangulation for every contour level."""
import sys,json,gzip,hashlib,math,struct
from pathlib import Path
from PIL import Image
import numpy as np
import contourpy
from collections import defaultdict

OUT=Path('public/etopo')
LEVELS=(10,20,50,100)
STEP=1/240
tiles={}
sources=[]
for fn in sys.argv[1:]:
    p=Path(fn)
    with Image.open(p) as im:
        scale=im.tag_v2[33550]; tie=im.tag_v2[33922]
        west,north=int(tie[3]),int(tie[4])
        assert im.size==(3600,3600) and abs(scale[0]-STEP)<1e-12 and abs(scale[1]-STEP)<1e-12
        a=np.array(im)
        assert a.shape==(3600,3600) and np.isfinite(a).all() and (a!=-99999).all()
        tiles[west,north]=a[::-1].copy()
        sources.append({'tile':f'N{north:02d}E{west:03d}','sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'nodes':int(a.size)})
assert len(tiles)==6, f'Expected all six Japanese coverage tiles, got {len(tiles)}'
# Native cell-centre grid. Each 1-degree cell includes the first node in its adjacent
# cell; shared boundaries have identical coordinates and elevations.
def cell(x,y):
    ix=np.arange(x*240,(x+1)*240+1)
    iy=np.arange(y*240,(y+1)*240+1)
    z=np.full((241,241),np.nan,np.float32)
    for (west,north),a in tiles.items():
        xmask=(ix>=west*240)&(ix<(west+15)*240)
        ymask=(iy>=(north-15)*240)&(iy<north*240)
        if not xmask.any() or not ymask.any():continue
        z[np.ix_(ymask,xmask)]=a[np.ix_(iy[ymask]-(north-15)*240,ix[xmask]-west*240)]
    if not np.isfinite(z).any():return None
    if np.nanmin(z)>-10 or np.nanmax(z)<-100:return {}
    cg=contourpy.contour_generator(x=(ix+.5)*STEP,y=(iy+.5)*STEP,z=np.ma.masked_invalid(z),name='serial',quad_as_tri=True,corner_mask=False)
    data={}
    for depth in LEVELS:
        lines=cg.lines(-depth)
        result=[]
        for line in lines:
            if len(line)<2:continue
            # Integer microdegrees; each level uses the same triangulation.
            pts=np.rint(line[:,::-1]*1e6).astype(np.int32).tolist()
            if len(pts)>=2:result.append(pts)
        if result:data[str(depth)]=result
    return data
# Japan including the major islands and remote Japanese islands; surrounding waters
# within a bounding region are included where the six official source tiles cover.
OUT.mkdir(exist_ok=True)
for old in OUT.glob('pack-*.gz'):old.unlink()
groups=defaultdict(dict);coverage=[];counts={str(d):0 for d in LEVELS}
for y in range(23,47):
    for x in range(121,155):
        v=cell(x,y)
        if v is None:continue
        key=f'{x}_{y}';coverage.append(key)
        if not v:continue
        groups[(x//5,y//5)][key]=v
        for d,ls in v.items():counts[d]+=len(ls)
def encode(k,v):
    x,y=map(int,k.split('_'));buf=bytearray(struct.pack('<HH',x,y))
    for d in LEVELS:
        lines=v.get(str(d),[]);buf+=struct.pack('<I',len(lines))
        for line in lines:
            buf+=struct.pack('<Iii',len(line),*line[0])
            old=line[0]
            for pt in line[1:]:
                a,b=pt[0]-old[0],pt[1]-old[1]
                assert -32768<=a<=32767 and -32768<=b<=32767
                buf+=struct.pack('<hh',a,b);old=pt
    return buf
def pack(obj):
    return gzip.compress(struct.pack('<H',len(obj))+b''.join(encode(k,v) for k,v in obj.items()),compresslevel=9,mtime=0)
index={}
for (gx,gy),group in sorted(groups.items()):
    chunk={};part=0
    def flush():
        global chunk,part
        if not chunk:return
        name=f'pack-{gx}-{gy}-{part}.bin.gz';raw=pack(chunk)
        (OUT/name).write_bytes(raw)
        for k in chunk:index[k]=name
        part+=1;chunk={}
    for k,v in sorted(group.items()):
        if chunk and len(pack({**chunk,k:v}))>65000:flush()
        chunk[k]=v
    flush()
meta={'source':'NOAA NCEI ETOPO 2022 15 arc-second (surface), DOI 10.25921/fd45-gt74','step':STEP,'scale':1000000,'format':'delta-int32-first-int16-rest-le','coverage':coverage,'index':index,'sources':sorted(sources,key=lambda v:v['tile']),'counts':counts}
(OUT/'index.json').write_text(json.dumps(meta,separators=(',',':')),encoding='utf-8')
print('VALIDATED source tiles:',len(sources),'coverage cells',len(coverage),'nonempty cells',len(index),'polylines',counts)
print('packs:',len(list(OUT.glob('*.gz'))),'total bytes:',sum(p.stat().st_size for p in OUT.glob('*.gz')),'max pack:',max(p.stat().st_size for p in OUT.glob('*.gz')))
