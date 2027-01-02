import sys,json,os,concurrent.futures as cf,urllib.request,re
import pyarrow.parquet as pq, pyarrow as pa, pyarrow.compute as pc
from shapely import wkb
rel,theme,typ=sys.argv[1:4]
BS=json.load(open('boxes.json'))
KEEP={'infrastructure':('aerialway',),'land_use':('winter_sports',)}
base='https://overturemaps-us-west-2.s3.amazonaws.com/'
def ls(p):
    out=[];tok=''
    while True:
        import urllib.parse as u
        t=urllib.request.urlopen(base+'?list-type=2&prefix='+u.quote(p)+(('&continuation-token='+u.quote(tok)) if tok else '')).read().decode()
        out+=list(zip(re.findall('<Key>([^<]*)',t),map(int,re.findall('<Size>(\\d+)',t))))
        m=re.search('<NextContinuationToken>([^<]*)',t)
        if not m: return out
        tok=m[1]
class R:
    def __init__(s,k,n): s.k,s.n,s.p,s.closed=k,n,0,False
    def size(s): return s.n
    def seek(s,o,w=0): s.p=o if w==0 else (s.p+o if w==1 else s.n+o); return s.p
    def tell(s): return s.p
    def readable(s): return True
    def seekable(s): return True
    def writable(s): return False
    def close(s): s.closed=True
    def flush(s): pass
    def read(s,n=-1):
        if n<0:n=s.n-s.p
        if n==0:return b''
        for a in range(4):
            try:
                d=urllib.request.urlopen(urllib.request.Request(base+urllib.parse.quote(s.k),headers={'Range':f'bytes={s.p}-{s.p+n-1}'}),timeout=60).read();break
            except Exception as e:
                if a==3: raise
        s.p+=len(d); return d
def one(kn):
    f=pq.ParquetFile(pa.PythonFile(R(*kn),'r')); md=f.metadata; rgs=[]
    names={md.schema.column(i).path:i for i in range(md.num_columns)}
    ix=[names['bbox.'+c] for c in('xmin','xmax','ymin','ymax')]
    for g in range(md.num_row_groups):
        r=md.row_group(g); st=[r.column(i).statistics for i in ix]
        if any(x is None for x in st): rgs.append(g);continue
        if any(st[0].min<=B[2] and st[1].max>=B[0] and st[2].min<=B[3] and st[3].max>=B[1] for B in BS.values()): rgs.append(g)
    res=[]
    for g in rgs:
        cols=[c for c in('bbox','geometry','subtype','class','names','source_tags') if c in f.schema_arrow.names]
        t=f.read_row_group(g,columns=cols)
        b=t['bbox'].combine_chunks()
        for nm,B in BS.items():
         m=pc.and_(pc.and_(pc.less_equal(b.field('xmin'),B[2]),pc.greater_equal(b.field('xmax'),B[0])),pc.and_(pc.less_equal(b.field('ymin'),B[3]),pc.greater_equal(b.field('ymax'),B[1])))
         for r in t.filter(m).to_pylist():
            if r.get('subtype') not in KEEP[typ] or r.get('class')=='pylon': continue
            g_=wkb.loads(r['geometry'])
            res.append({'type':'Feature','geometry':g_.__geo_interface__,'properties':{'resort':nm,'subtype':r.get('subtype'),'class':r.get('class'),'name':(r.get('names') or {}).get('primary'),'tags':dict(r.get('source_tags') or [])}})
    return res
ks=[k for k in ls(f'release/{rel}/theme={theme}/type={typ}/') if k[0].endswith('.parquet')]
print(typ,len(ks),'files',flush=True)
with cf.ThreadPoolExecutor(12) as e: fe=[x for r in e.map(one,ks) for x in r]
json.dump({'type':'FeatureCollection','features':fe},open(f'ovm_{typ}.json','w'))
from collections import Counter
print(typ,Counter((x['properties']['subtype'],x['properties']['class'],x['geometry']['type']) for x in fe).most_common(25))
