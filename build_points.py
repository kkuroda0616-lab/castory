"""Create a compact nationwide search+cluster index from the existing public point dataset.
Run only when refreshing the upstream data. Retains its source/verification metadata.
"""
import concurrent.futures,json,pathlib,urllib.request,time
BASE='https://japan-fishing-depth-data.onrender.com/'
OUT=pathlib.Path(__file__).resolve().parent/'public'
CACHE=pathlib.Path('/tmp/castory-points');CACHE.mkdir(exist_ok=True)
def fetch(name):
 p=CACHE/name
 if not p.exists():
  for i in range(3):
   try:
    with urllib.request.urlopen(BASE+name,timeout=25) as r:
     s=r.read().decode();payload=json.loads(s[s.index('(')+1:s.rindex(')')]) if name=='point-index.js' else json.loads('['+s[s.index('(')+1:s.rindex(')')]+']')
    p.write_text(s);break
   except Exception:
    if i==2:raise
    time.sleep(1+i)
 s=p.read_text()
 return json.loads(s[s.index('(')+1:s.rindex(')')]) if name=='point-index.js' else json.loads('['+s[s.index('(')+1:s.rindex(')')]+']')
def cell(k):
 a=fetch('points-'+k+'.js');assert a[0]==k and isinstance(a[1],list),k
 return a[1]
index=fetch('point-index.js');print('cells',len(index['cells']),flush=True)
allrows=[]
with concurrent.futures.ThreadPoolExecutor(max_workers=6) as e:
 for i,rows in enumerate(e.map(cell,index['cells']),1):
  allrows.extend(rows)
  if i%20==0:print(i,len(allrows),flush=True)
# Keep full details in the source's own cells. The compact copy is sufficient for search and sensible fallback.
# Fields: id, name, latitude, longitude, type, status, coordinate status, prefecture, municipality, aliases, source.
out=[];seen=set()
for p in allrows:
 if p.get('kind')=='shop' or not p.get('name') or p.get('id') in seen:continue
 seen.add(p['id'])
 assert isinstance(p['lat'],(int,float)) and isinstance(p['lon'],(int,float))
 out.append([p['id'],p['name'],round(p['lat'],6),round(p['lon'],6),p.get('kind',''),p.get('status','unknown'),p.get('coordinateStatus','pending'),p.get('prefecture','') or '',p.get('municipality','') or p.get('municipalityCandidate','') or '',p.get('aliases',[])])
for i in range(0,len(out),1010):
 (OUT/f'fishing-points-{i//1010}.json').write_text(json.dumps(out[i:i+1010],separators=(',',':'),ensure_ascii=False))
from collections import Counter
print('TOTAL',len(out),sum(p.stat().st_size for p in OUT.glob('fishing-points-*.json')),Counter(p[4] for p in out),Counter(p[6] for p in out),flush=True)
