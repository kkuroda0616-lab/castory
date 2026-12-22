"""Single national reference bathymetry; publish only derived contours, never source grids.
Requires Python GDAL, numpy, scipy, Pillow, contourpy. Run after fetch_depth_sources.py.
Sources: NIED GtTM (Chikasada 2020), NOAA ETOPO 2022, GSJ elevation tiles from CAO,
legacy 10/20 m survey for model comparison (not independently overlaid).
"""
import argparse, collections, gzip, hashlib, json, math, struct, time
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates, distance_transform_edt
from osgeo import gdal
import contourpy
N=1800;STEP=1/N;LEVELS=(10,20,50,100);SOURCES=(('caonankai',12),('caonihonkaiko',11))
WEST,SOUTH,EAST,NORTH=121,20,155,47
SIZE=5728604151

def ease(t):
 t=np.clip(t,0,1);return t*t*(3-2*t)
def sha(path):
 h=hashlib.sha256()
 with path.open('rb') as f:
  while b:=f.read(4*1024*1024):h.update(b)
 return h.hexdigest()
class Base:
 def __init__(self,root):
  p=root/'WholeJapan2020.grd';assert p.stat().st_size==SIZE
  assert len(list((root/'gttm-ranges').iterdir()))==171,'Incomplete GtTM source'
  gdal.SetConfigOption('GDAL_SKIP','netCDF');gdal.AllRegister();gdal.UseExceptions();gdal.SetCacheMax(256*1024*1024)
  self.gt=gdal.Open('HDF5:"'+str(p.resolve())+'"://z') or gdal.Open(str(p.resolve()))
  assert self.gt.RasterXSize==68401 and self.gt.RasterYSize==52201
  self.noaa=np.full((10800,10800),np.nan,np.float32);self.noaas=[]
  for f in sorted((root/'noaa').glob('*.tif')):
   with Image.open(f) as im:
    t=im.tag_v2[33922];s=im.tag_v2[33550];w,n=int(t[3]),int(t[4]);a=np.array(im)
    assert a.shape==(3600,3600) and abs(s[0]-1/240)<1e-9 and np.isfinite(a).all() and (a!=-99999).all()
    i=(w-120)*240;j=(n-30)*240;self.noaa[j:j+3600,i:i+3600]=a[::-1]
    self.noaas.append({'tile':f'N{n}E{w}','sha256':sha(f)})
  assert len(self.noaas)==9 and np.isfinite(self.noaa).all()
  # Explicit sign and axis check against known ocean/land in NOAA. GtTM uses depth-positive values.
  places=[(135.5,34.7),(138.73,35.36),(137,34.68),(142,36),(130.5,31.7),(140.1,39.7),(141,42),(133,35.5),(135,32)]
  pts=np.array(places);truth=self.noaa_points(pts[:,0],pts[:,1]);alts=[]
  for flip in (False,True):
   a=np.array([self.gt.ReadAsArray(round((x-117)*N),52200-round((y-20)*N) if flip else round((y-20)*N),1,1)[0,0] for x,y in places]);
   for sign in (-1,1):alts.append((float(np.nanmedian(abs(a*sign-truth))),flip,sign))
  alts.sort();err,self.flip,self.sign=alts[0];assert np.isfinite(err) and err<100 and alts[1][0]>err*1.2,alts
  print('GtTM orientation verified: flip',self.flip,'sign',self.sign,'median NOAA comparison',err,flush=True)
 def noaa_points(self,x,y):return map_coordinates(self.noaa,[(y-15)*240-.5,(x-120)*240-.5],order=1,mode='nearest',prefilter=False)
 def noaa_cell(self,x,y,n=N):
  xs=(x-120)*240+np.linspace(0,240,n+1)-.5;ys=(y-15)*240+np.linspace(0,240,n+1)-.5
  ix=np.floor(xs).astype(int);iy=np.floor(ys).astype(int);xf=(xs-ix).astype(np.float32);yf=(ys-iy).astype(np.float32);j=iy.min()
  a=self.noaa[j:iy.max()+2,:];b=a[:,ix]*(1-xf)+a[:,ix+1]*xf
  return (b[iy-j,:]*(1-yf[:,None])+b[iy-j+1,:]*yf[:,None]).astype(np.float32)
 def gt_cell(self,x,y):
  i=(x-117)*N;j=(y-20)*N
  a=self.gt.ReadAsArray(i,52200-(j+N) if self.flip else j,N+1,N+1)
  return (a[::-1] if self.flip else a).astype(np.float32)*self.sign

def old_points(root,x,y):
 out=[]
 for d in (10,20):
  f=root/'old'/f'{d}-{x}_{y}.json'
  if not f.exists():continue
  geo=json.loads(f.read_text());lines=geo['coordinates'] if geo['type']=='MultiLineString' else [geo['coordinates']]
  for line in lines:
   if len(line)<2:continue
   a=np.array(line,np.float64);dist=np.hypot(np.diff(a[:,0])*math.cos(math.radians(y+.5)),np.diff(a[:,1]));s=np.r_[0,np.cumsum(dist)]
   if s[-1]<1e-8:continue
   t=np.linspace(0,s[-1],max(2,min(200,math.ceil(s[-1]/.004)+1)));xx=np.interp(t,s,a[:,0]);yy=np.interp(t,s,a[:,1]);v=(xx>=x)&(xx<=x+1)&(yy>=y)&(yy<=y+1)
   out.extend(zip(xx[v],yy[v],np.full(v.sum(),-d)))
 return np.array(out,dtype=float).reshape(-1,3)

def compare_old(b,root):
 idx=json.loads((root/'old-index.json').read_text());keys=set(k for d in (10,20) for k in idx[str(d)]['cells']);prefs={};stats={}
 for k in sorted(keys):
  x,y=map(int,k.split('_'))
  if not(WEST<=x<EAST and SOUTH<=y<NORTH):continue
  p=old_points(root,x,y)
  if len(p)<12:continue
  g=map_coordinates(b.gt_cell(x,y),[(p[:,1]-y)*N,(p[:,0]-x)*N],order=1,mode='nearest',prefilter=False);n=b.noaa_points(p[:,0],p[:,1]);v=np.isfinite(g)&np.isfinite(n)
  if v.sum()<12:continue
  score=lambda q:float(np.median(q)+.25*np.quantile(q,.75))
  gs=score(abs(g[v]-p[v,2]));ns=score(abs(n[v]-p[v,2]));pref=0 if ns+2<gs*.7 else 1
  # Old survey is a robust independent comparison, not authoritative current chart depth.
  prefs[x,y]=pref;stats[k]={'n':int(v.sum()),'GtTM':round(gs,3),'NOAA':round(ns,3),'preferred':'GtTM' if pref else 'NOAA'}
 print('Legacy comparison',len(stats),'cells',sum(s['n'] for s in stats.values()),'points; NOAA preferred',sum(v==0 for v in prefs.values()),flush=True)
 assert len(stats)>60
 return prefs,stats

def weights(x,y,prefs):
 u=np.linspace(0,1,N+1,dtype=np.float32);l=.5*(1-ease(u/.08));r=.5*(1-ease((1-u)/.08));c=1-l-r;w=[l,c,r];z=np.zeros((N+1,N+1),np.float32)
 for j in (-1,0,1):
  for i in (-1,0,1):
   if prefs.get((x+i,y+j),1):z+=w[j+1][:,None]*w[i+1][None,:]
 return z
class Fine:
 def __init__(self,root):
  self.tiles={};self.by=collections.defaultdict(set)
  for p in sorted((root/'gsj').glob('*.png')):
   sid,z,x,y=p.stem.split('-');z,x,y=map(int,(z,x,y));a=np.array(Image.open(p).convert('RGBA'),dtype=np.int32);v=a[:,:,0]*65536+a[:,:,1]*256+a[:,:,2];ok=(a[:,:,3]!=0)&(v!=8388608);v[v>8388608]-=16777216;v=v.astype(np.float32)/100;v[~ok]=np.nan;self.tiles[sid,z,x,y]=v;self.by[sid,z].add((x,y))
  print('GSJ marine tiles',len(self.tiles),flush=True);assert len(self.tiles)>10
 def refine(self,x,y,base):
  used=0;lon=x+np.arange(N+1)/N;lat=y+np.arange(N+1)/N
  for sid,z in reversed(SOURCES):
   ws=256*2**z;px=(lon+180)/360*ws-.5;py=(1-np.arcsinh(np.tan(np.deg2rad(lat)))/np.pi)*ws/2-.5;halo=26
   ix=int(math.floor(px.min()))-halo;ex=int(math.ceil(px.max()))+halo+1;iy=int(math.floor(py.min()))-halo;ey=int(math.ceil(py.max()))+halo+1
   tiles=[(tx,ty) for tx,ty in self.by[sid,z] if tx*256<ex and (tx+1)*256>ix and ty*256<ey and (ty+1)*256>iy]
   if not tiles:continue
   # Use only pixels backed by observations; feather the validity boundary in
   # scalar elevation space, not independently for each depth level.
   mosaic=np.full((ey-iy,ex-ix),np.nan,np.float32)
   for tx,ty in tiles:
    a=max(ix,tx*256);b=min(ex,(tx+1)*256);c=max(iy,ty*256);d=min(ey,(ty+1)*256)
    mosaic[c-iy:d-iy,a-ix:b-ix]=self.tiles[sid,z,tx,ty][c-ty*256:d-ty*256,a-tx*256:b-tx*256]
   valid=np.isfinite(mosaic)
   if not valid.any():continue
   dist=distance_transform_edt(valid).astype(np.float32);xx=px-ix;yy=py-iy;xi=np.floor(xx).astype(int);yi=np.floor(yy).astype(int);xf=(xx-xi).astype(np.float32);yf=(yy-yi).astype(np.float32)
   def sample(v):
    rows=v[:,xi]*(1-xf)+v[:,xi+1]*xf
    return rows[yi,:]*(1-yf[:,None])+rows[yi+1,:]*yf[:,None]
   vals=sample(np.nan_to_num(mosaic,nan=0));support=sample(valid.astype(np.float32));w=ease(sample(dist)/24);w[support<.999]=0;m=w>0
   if m.any():base[m]=base[m]*(1-w[m])+vals[m]*w[m];used+=int(m.sum())
  return base,used

def encode(x,y,z):
 # Same triangulation, single field, tie-break exact depth plateaus by <1 mm.
 # No averaging or overlaid vector lines between unrelated contour sources.
 c=contourpy.contour_generator(x=x+np.arange(N+1)*STEP,y=y+np.arange(N+1)*STEP,z=np.ma.masked_invalid(z.astype(np.float64)+.001),quad_as_tri=True,corner_mask=False,name='serial');raw=bytearray(struct.pack('<HH',x,y));counts={};seams={}
 for d in LEVELS:
  lines=[];edges=collections.defaultdict(set)
  for l in c.lines(-d):
   p=np.rint(l[:,::-1]*1e6).astype(np.int32);q=[]
   for a in p.tolist():
    if q and a==q[-1]:continue
    if len(q)>1 and a==q[-2]:q.pop();continue
    q.append(a)
   if len(q)<2:continue
   p=np.asarray(q,dtype=np.int32);delta=np.diff(p,axis=0);assert np.max(abs(delta))<=32767
   for a in (p[0],p[-1]):
    if a[1]==x*1000000:edges['W'].add(int(a[0]))
    if a[1]==(x+1)*1000000:edges['E'].add(int(a[0]))
    if a[0]==y*1000000:edges['S'].add(int(a[1]))
    if a[0]==(y+1)*1000000:edges['N'].add(int(a[1]))
   lines.append(struct.pack('<Iii',len(p),*p[0])+delta.astype('<i2').tobytes())
  raw+=struct.pack('<I',len(lines))+b''.join(lines);counts[str(d)]=len(lines);seams[d]={k:sorted(v) for k,v in edges.items()}
 return bytes(raw),counts,seams

def main():
 ap=argparse.ArgumentParser();ap.add_argument('--input',type=Path,default=Path('.depth-work'));ap.add_argument('--output',type=Path,default=Path('public/hybrid-depth'));ap.add_argument('--pilot',action='store_true');a=ap.parse_args();root=a.input;out=a.output;out.mkdir(parents=True,exist_ok=True);b=Base(root);pref,compare=compare_old(b,root);fine=Fine(root)
 cells=[(136,34),(135,34),(134,34),(133,35),(136,35),(139,35),(141,43)] if a.pilot else [(x,y) for y in range(SOUTH,NORTH) for x in range(WEST,EAST)]
 groups=collections.defaultdict(dict);coverage=[];counts=collections.Counter();stats={};seams={};t=time.monotonic()
 for i,(x,y) in enumerate(cells,1):
  key=f'{x}_{y}';coverage.append(key);g=b.gt_cell(x,y);coarse=b.noaa_cell(x,y,240);lo=min(float(np.nanmin(g)),float(np.nanmin(coarse)));hi=max(float(np.nanmax(g)),float(np.nanmax(coarse)))
  if lo>-10 or hi<-100:continue
  w=weights(x,y,pref);n=b.noaa_cell(x,y);z=np.where(np.isfinite(g),g*w+n*(1-w),n).astype(np.float32);del g,n,w
  z,nodes=fine.refine(x,y,z);raw,c,edge=encode(x,y,z);seams[x,y]=edge
  if sum(c.values()):groups[x//5,y//5][key]=raw;counts.update(c);stats[key]={'lines':c,'gsjNodes':nodes,'preferred':'GtTM' if pref.get((x,y),1) else 'NOAA'}
  if i%25==0 or a.pilot:print('Cells',i,'/',len(cells),'contour cells',len(stats),'elapsed',round(time.monotonic()-t,1),flush=True)
 # Neighbor seam QA: endpoints coincide, allowing microdegree rounding tolerance.
 seam_issues=[];tested=0
 for (x,y),e in seams.items():
  for other,side,opp in [((x+1,y),'E','W'),((x,y+1),'N','S')]:
   if other not in seams:continue
   for d in LEVELS:
    left=e[d].get(side,[]);right=seams[other][d].get(opp,[]);tested+=1
    # 2 microdegrees ~= 0.2m numerical tolerance. Report nonmatching endpoints.
    for f,g in [(left,right),(right,left)]:
     if any(not any(abs(p-q)<=2 for q in g) for p in f):seam_issues.append((x,y,side,d,len(left),len(right)));break
 # True crossings cannot occur on the common continuous triangulated surface;
 # validation also catches seam discontinuities introduced by rounding or mixing.
 print('Seam checks',tested,'unmatched',len(seam_issues),seam_issues[:8],flush=True)
 if seam_issues:raise RuntimeError('Inconsistent neighbor endpoints: '+str(seam_issues[:10]))
 for p in out.glob('pack-*.bin.gz'):p.unlink()
 pack=lambda v:gzip.compress(struct.pack('<H',len(v))+b''.join(v.values()),compresslevel=6,mtime=0)
 idx={}
 for (gx,gy),group in sorted(groups.items()):
  v={};part=0
  def flush():
   nonlocal v,part
   if not v:return
   name=f'pack-{gx}-{gy}-{part}.bin.gz';(out/name).write_bytes(pack(v))
   for k in v:idx[k]=name
   v={};part+=1
  for k,r in sorted(group.items()):
   if v and len(pack({**v,k:r}))>180000:flush()
   v[k]=r
  flush()
 meta={'format':'delta-int32-first-int16-rest-le','model':'CASTORY hybrid 2026-12','source':'N. Chikasada (2020) GtTM doi:10.17598/NIED.0021 CC BY 4.0; NOAA NCEI ETOPO 2022 doi:10.25921/fd45-gt74; AIST GSJ numeric elevation tiles derived from CAO terrain; Ministry of Environment and JODC legacy survey contour comparison','step':STEP,'scale':1000000,'coverage':coverage,'index':idx,'counts':dict(counts),'noaaSources':b.noaas,'gttmBytes':SIZE,'legacyComparison':{'cells':len(compare),'samples':sum(s['n'] for s in compare.values()),'NOAApreferred':sum(v==0 for v in pref.values())},'gsjTileCount':len(fine.tiles),'gsjRefinedCells':sum(s['gsjNodes']>0 for s in stats.values()),'seamChecks':tested,'seamIssues':len(seam_issues),'pilot':a.pilot}
 (out/'index.json').write_text(json.dumps(meta,ensure_ascii=False,separators=(',',':')));(root/'report.json').write_text(json.dumps({'metadata':meta,'legacy':compare,'cells':stats},ensure_ascii=False,separators=(',',':')))
 print('DONE',len(coverage),'coverage',len(idx),'nonempty',len(set(idx.values())),'packs',sum(p.stat().st_size for p in out.glob('*.gz')),'bytes',dict(counts),flush=True)
if __name__=='__main__':main()
