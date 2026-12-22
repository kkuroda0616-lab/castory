"""Fetch official source grids and legacy reference lines; raw files are local only."""
import collections, concurrent.futures as cf, glob, hashlib, io, json, math, os, pathlib, sys, time, urllib.request
from PIL import Image
import numpy as np
ROOT=pathlib.Path(sys.argv[1] if len(sys.argv)>1 else '.depth-work');ROOT.mkdir(parents=True,exist_ok=True)
GT='https://kiyuu.bosai.go.jp/GtTM/WholeJapan2020.grd';SIZE=5728604151;CHUNK=32*1024*1024
NOAA='https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO2022/data/15s/15s_surface_elev_gtif/'
OLD='https://japan-fishing-depth-data.onrender.com/'
GSJ='https://tiles.gsj.jp/tiles/elev/'
def fetch(url,attempts=3):
 for i in range(attempts):
  try:
   with urllib.request.urlopen(url,timeout=75) as r:return r.read()
  except Exception as e:
   if getattr(e,'code',None)==404 or i==attempts-1:raise
   time.sleep(2+i*2)
def download_gt():
 path=ROOT/'WholeJapan2020.grd';mark=ROOT/'gttm-ranges';mark.mkdir(exist_ok=True);fd=os.open(path,os.O_RDWR|os.O_CREAT,0o644);os.ftruncate(fd,SIZE)
 chunks=list(range((SIZE+CHUNK-1)//CHUNK))
 def get(i):
  end=min((i+1)*CHUNK,SIZE)-1;start=i*CHUNK;done=mark/str(i)
  if done.exists():return
  for n in range(4):
   try:
    with urllib.request.urlopen(urllib.request.Request(GT,headers={'Range':f'bytes={start}-{end}'}),timeout=110) as r:
     assert r.status==206 and r.headers.get('Content-Range')==f'bytes {start}-{end}/{SIZE}'
     pos=start
     while b:=r.read(1024*1024):
      assert pos+len(b)<=end+1
      assert os.pwrite(fd,b,pos)==len(b);pos+=len(b)
     assert pos==end+1
    done.touch();return
   except Exception as e:
    print('GtTM retry',i,n,str(e)[:100],flush=True);time.sleep(3+n*2)
  raise RuntimeError(f'GtTM missing range {i}')
 with cf.ThreadPoolExecutor(max_workers=8) as ex:
  for i,_ in enumerate(ex.map(get,chunks),1):
   if i%10==0 or i==len(chunks):print('GtTM verified',i,'/',len(chunks),flush=True)
 os.fsync(fd);os.close(fd);assert len(list(mark.iterdir()))==len(chunks)
def download_noaa():
 p=ROOT/'noaa';p.mkdir(exist_ok=True)
 def get(t):
  n,e=t;name=f'ETOPO_2022_v1_15s_N{n:02d}E{e:03d}_surface.tif';dest=p/name
  if not dest.exists():dest.write_bytes(fetch(NOAA+name))
  with Image.open(dest) as im:assert im.size==(3600,3600)
  print('NOAA verified',name,flush=True)
 with cf.ThreadPoolExecutor(max_workers=5) as ex:list(ex.map(get,[(n,e) for n in [30,45,60] for e in [120,135,150]]))
def download_old():
 p=ROOT/'old';p.mkdir(exist_ok=True);raw=fetch(OLD+'index-v2.js').decode();idx=json.loads(raw[raw.index('(')+1:raw.rindex(')')]);tasks=[(d,k) for d in (10,20) for k in idx[str(d)]['cells']]
 def get(t):
  d,k=t;dest=p/f'{d}-{k}.json'
  if dest.exists():return
  raw=fetch(OLD+f'd2-{d}-{k}.js').decode();prefix=f'window.receiveDepthCell({d},"{k}",';assert raw.startswith(prefix)
  geo=json.loads(raw[len(prefix):raw.rindex(')')]);assert geo['type'] in ('LineString','MultiLineString');dest.write_text(json.dumps(geo,separators=(',',':')))
 with cf.ThreadPoolExecutor(max_workers=5) as ex:
  for i,_ in enumerate(ex.map(get,tasks),1):
   if i%25==0 or i==len(tasks):print('Legacy verified',i,'/',len(tasks),flush=True)
 (ROOT/'old-index.json').write_text(json.dumps(idx))
def tile(lat,lon,z):return int((lon+180)/360*2**z),int((1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*2**z)
def download_gsj():
 p=ROOT/'gsj';p.mkdir(exist_ok=True);sources=[('caonankai',12,(122.6,23.8,142.7,38.6)),('caonihonkaiko',11,(136.9,32,149.4,46.9))];by=collections.defaultdict(collections.Counter);tasks=set()
 for f in glob.glob('public/fishing-points-*.json'):
  for a in json.load(open(f)):
   lat,lon=a[2:4]
   for sid,z,(w,s,e,n) in sources:
    if w<lon<e and s<lat<n:
     t=tile(lat,lon,z);by[sid,a[7]][t]+=1
     if any(k in a[1] for k in ['師崎','冨具崎','吉良','西幡豆','宮崎漁港','清水港','明石浦','大蔵海岸','アジュール舞子','岩見漁港','堺泉北','釧路','宮古港','石巻','那覇','鹿児島港','長崎港','和歌山港']):tasks.add((sid,z,*t))
 for (sid,pref),counts in sorted(by.items()):
  z=next(z for i,z,_ in sources if i==sid);selected=[]
  for t,_ in counts.most_common():
   if any(max(abs(t[0]-a[0]),abs(t[1]-a[1]))<2 for a in selected):continue
   selected.append(t);tasks.add((sid,z,*t))
   if len(selected)>=2:break
 # Known validation locations, including West Japan, Hokkaido and Okinawa.
 for lat,lon in [(34.697789,136.975798),(34.639191,134.990356),(35.016,138.498),(35.685997,136.056132),(35.463444,133.048685),(37.959365,139.072805),(43.204417,141.024203),(42.980097,144.327448),(39.622102,141.973783),(26.244217,127.661156),(31.520176,130.55286),(32.715413,129.803957),(34.170979,135.121245),(34.545948,135.369566),(38.399601,141.278501)]:
  for sid,z,(w,s,e,n) in sources:
   if w<lon<e and s<lat<n:tasks.add((sid,z,*tile(lat,lon,z)))
 def get(t):
  sid,z,x,y=t;dest=p/f'{sid}-{z}-{x}-{y}.png';missing=dest.with_suffix('.missing')
  if dest.exists() or missing.exists():return
  try:raw=fetch(GSJ+f'{sid}/{z}/{y}/{x}.png')
  except Exception as e:
   if getattr(e,'code',None)==404:missing.write_text('404');return
   raise
  a=np.array(Image.open(io.BytesIO(raw)).convert('RGBA'),dtype=np.int32);assert a.shape==(256,256,4)
  v=a[:,:,0]*65536+a[:,:,1]*256+a[:,:,2];valid=(v!=8388608)&(a[:,:,3]!=0);v[v>8388608]-=16777216
  if np.any(valid&(v<0)):dest.write_bytes(raw)
  else:missing.write_text('No marine grid')
 with cf.ThreadPoolExecutor(max_workers=4) as ex:
  for i,_ in enumerate(ex.map(get,sorted(tasks)),1):
   if i%20==0 or i==len(tasks):print('GSJ processed',i,'/',len(tasks),flush=True)
 assert len(list(p.glob('*.png')))>10
 (ROOT/'gsj-plan.json').write_text(json.dumps(sorted(tasks)))
if __name__=='__main__':
 with cf.ThreadPoolExecutor(max_workers=4) as ex:
  jobs=[ex.submit(f) for f in (download_gt,download_noaa,download_old,download_gsj)]
  for j in cf.as_completed(jobs):j.result()
 print('All source downloads verified',flush=True)
