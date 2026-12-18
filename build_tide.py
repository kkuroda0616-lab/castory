"""Download public JMA prediction text and package it into small static regional bundles.
No synthetic tide values, and no browser cross-origin dependency. See README for provenance.
"""
import argparse, concurrent.futures, datetime, gzip, hashlib, html, json, pathlib, re, time, urllib.request
from html.parser import HTMLParser
ROOT=pathlib.Path(__file__).resolve().parent
OUT=ROOT/'public'/'tide-data'
CACHE=pathlib.Path('/tmp/castory-jma-cache')
BASE='https://www.data.jma.go.jp/kaiyou/'
AGENT='CASTORY tide table reader (static, public forecast; cache annual files)'
def get(url):
    request=urllib.request.Request(url,headers={'User-Agent':AGENT})
    with urllib.request.urlopen(request,timeout=30) as response:
        if response.status!=200:raise ValueError('HTTP '+str(response.status))
        return response.read()
def coord(s):
    a=re.search(r'(\d+)\s*[゜°]\s*(\d+)',s)
    if not a:raise ValueError(s)
    return round(int(a[1])+int(a[2])/60,5)
class Table(HTMLParser):
    def __init__(self):
        super().__init__();self.rows=[];self.row=None;self.cell=None
    def handle_starttag(self,tag,attrs):
        if tag=='tr':self.row=[]
        if tag=='td' and self.row is not None:self.cell=''
    def handle_data(self,d):
        if self.cell is not None:self.cell+=d
    def handle_endtag(self,tag):
        if tag=='td' and self.cell is not None:
            self.row.append(self.cell.strip());self.cell=None
        if tag=='tr' and self.row is not None:
            self.rows.append(self.row);self.row=None
def stations(year):
    path=CACHE/f'stations-{year}.html'
    if not path.exists():
        u=BASE+f'db/tide/suisan/station{year}.php'
        path.write_bytes(get(u))
    p=Table();p.feed(path.read_bytes().decode('utf-8'))
    out=[]
    for r in p.rows:
        if len(r)<6 or not r[0].isdigit() or not re.fullmatch('[A-Z0-9]{2}',r[1]):continue
        out.append({'code':r[1],'name':r[2],'lat':coord(r[3]),'lon':coord(r[4])})
    assert 200<=len(out)<=300 and len({v['code'] for v in out})==len(out),f'invalid station list {year} {len(out)}'
    return out
def read_tide(raw,code,year):
    rows=raw.decode('ascii').splitlines()
    expected=(datetime.date(year+1,1,1)-datetime.date(year,1,1)).days
    assert len(rows)==expected,(code,year,'row count',len(rows))
    data=[]
    for i,s in enumerate(rows):
        assert len(s)==136 and s[78:80]==code,(code,year,i,len(s),s[78:80])
        dt=datetime.date(2000+int(s[72:74]),int(s[74:76]),int(s[76:78]))
        assert dt==datetime.date(year,1,1)+datetime.timedelta(days=i),(code,year,i,dt)
        hourly=[int(s[j:j+3]) for j in range(0,72,3)]
        assert all(-300<=v<999 for v in hourly),(code,year,i,hourly)
        events=[]
        for typ,start in ((1,80),(0,108)):
            for j in range(start,start+28,7):
                h=int(s[j:j+2]);m=int(s[j+2:j+4]);val=int(s[j+4:j+7])
                if (h,m,val)==(99,99,999):continue
                assert 0<=h<=23 and 0<=m<=59 and -300<=val<999,(code,year,i,h,m,val)
                events.append([h*60+m,val,typ])
        data.append([hourly,sorted(events)])
    return data
def fetch_job(job):
    y,st=job;code=st['code'];p=CACHE/f'{y}-{code}.txt'
    for attempt in range(3):
        try:
            if not p.exists():
                raw=get(BASE+f'data/db/tide/suisan/txt/{y}/{code}.txt')
                read_tide(raw,code,y);p.write_bytes(raw)
            return y,code,read_tide(p.read_bytes(),code,y)
        except Exception as e:
            if p.exists():p.unlink()
            if attempt==2:raise RuntimeError(f'{y} {code}: {e}')
            time.sleep(1+attempt)
def pack(years,workers=5,only=None):
    CACHE.mkdir(exist_ok=True);OUT.mkdir(exist_ok=True)
    lists={y:stations(y) for y in years}
    if only:lists={y:[s for s in ss if s['code'] in only] for y,ss in lists.items()}
    jobs=[(y,st) for y,ss in lists.items() for st in ss]
    print('JMA annual files',len(jobs),flush=True)
    result={y:{} for y in years};errors=[]
    with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
        for i,f in enumerate(concurrent.futures.as_completed([pool.submit(fetch_job,j) for j in jobs]),1):
            try:
                y,c,data=f.result();result[y][c]=data
            except Exception as e:errors.append(str(e));print('ERROR',e,flush=True)
            if i%20==0 or i==len(jobs):print(i,'/',len(jobs),flush=True)
    if errors:print('FAILED',len(errors),errors,flush=True)
    index={'years':years,'source':'気象庁 潮位表（天文潮位）','stations':{}}
    for y,ss in lists.items():
        # 5 adjacent stations per gzip archive, small transfer; filenames stable by year and group.
        available=[st for st in ss if st['code'] in result[y]]
        for n in range(0,len(available),5):
            group=available[n:n+5];fname=f'{y}-{n//5:02d}.gz'
            obj={st['code']:result[y][st['code']] for st in group}
            raw=json.dumps(obj,separators=(',',':'),ensure_ascii=False).encode()
            (OUT/fname).write_bytes(gzip.compress(raw,compresslevel=9,mtime=0))
            for st in group:
                index['stations'].setdefault(st['code'],{**st,'files':{}})['files'][str(y)]=fname
    (OUT/'index.json').write_text(json.dumps(index,separators=(',',':'),ensure_ascii=False))
    print('OUTPUT',len(index['stations']),len(list(OUT.glob('*.gz'))),sum(p.stat().st_size for p in OUT.glob('*')),flush=True)
    if errors:raise SystemExit(1)
if __name__=='__main__':
    ap=argparse.ArgumentParser();ap.add_argument('--years',nargs='+',type=int,default=[2026,2027]);ap.add_argument('--only',nargs='+');ap.add_argument('--workers',type=int,default=5);a=ap.parse_args();pack(a.years,a.workers,a.only)
