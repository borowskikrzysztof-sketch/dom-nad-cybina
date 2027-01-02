"""Buduje assets/data/resorts.json z Overture Maps (dane © OpenStreetMap contributors, ODbL) + wysokości AWS Terrain Tiles."""
import json,os,math,subprocess,concurrent.futures as cf,numpy as np
from PIL import Image
from collections import defaultdict
OV=os.environ['OV_DIR']; D=os.environ['DEM_DIR']; HERE=os.path.dirname(os.path.abspath(__file__))
N={'bialka':('Białka Tatrzańska','Kotelnica, Bania, Kaniówka','PL'),'kasprowy':('Zakopane – Kasprowy Wierch','Tatry','PL'),'szczyrk':('Szczyrk','Beskid Śląski','PL'),'jaworzyna':('Krynica – Jaworzyna','Beskid Sądecki','PL'),'zieleniec':('Zieleniec','Góry Orlickie','PL'),'karpacz':('Karpacz – Kopa','Karkonosze','PL'),'szklarska':('Szklarska Poręba – Szrenica','Karkonosze','PL'),'czarna-gora':('Czarna Góra – Sienna','Masyw Śnieżnika','PL'),'wisla':('Wisła','Beskid Śląski','PL'),'korbielow':('Korbielów – Pilsko','Beskid Żywiecki','PL'),'ski-jurgow':('Jurgów Ski','Podhale','PL'),'swieradow':('Świeradów-Zdrój','Góry Izerskie','PL'),'chopok':('Jasná – Chopok','Niskie Tatry','SK'),'tatranska-lomnica':('Tatranská Lomnica','Wysokie Tatry','SK')}
Z=13; tiles={}
def need(lon,lat):
    n=256*2**Z; return (lon+180)/360*n,(1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*n
def tile(k):
    p=f'{D}/{Z}_{k[0]}_{k[1]}.png'
    if not os.path.exists(p): subprocess.run(['curl','-sf','--retry','3','-o',p,f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{k[0]}/{k[1]}.png'],check=True)
    a=np.asarray(Image.open(p).convert('RGB')).astype(float); return k,a[...,0]*256+a[...,1]+a[...,2]/256-32768
def ele(lon,lat):
    x,y=need(lon,lat); x-=.5;y-=.5; i,j=int(x),int(y); a,b=x-i,y-j
    g=lambda X,Y:tiles[(X//256,Y//256)][Y%256,X%256]
    return (g(i,j)*(1-a)+g(i+1,j)*a)*(1-b)+(g(i,j+1)*(1-a)+g(i+1,j+1)*a)*b
def dist(a,b): k=math.cos(math.radians(a[1])); return math.hypot((a[0]-b[0])*k,a[1]-b[1])*111195
def dens(c,step=60):
    o=[c[0]]
    for a,b in zip(c,c[1:]):
        n=max(1,int(dist(a,b)//step)); o+=[(a[0]+(b[0]-a[0])*q/n,a[1]+(b[1]-a[1])*q/n) for q in range(1,n+1)]
    return o
P=[f for f in json.load(open(f'{OV}/ovm_land_use.json'))['features'] if f['geometry']['type']=='LineString' and f['properties']['class'] in('downhill','connection')]
L=[f for f in json.load(open(f'{OV}/ovm_infrastructure.json'))['features'] if f['geometry']['type']=='LineString' and f['properties']['class']!='aerialway_station']
ks=set()
for f in P+L:
    f['c']=dens([tuple(q[:2]) for q in f['geometry']['coordinates']])
    for q in f['c']:
        x,y=need(*q)
        for dx in(-2,2):
            for dy in(-2,2): ks.add((int(x+dx)//256,int(y+dy)//256))
print(len(ks),'kafelków')
with cf.ThreadPoolExecutor(16) as e: tiles.update(e.map(tile,ks))
DIFF={'novice':'novice','easy':'easy','intermediate':'intermediate','advanced':'advanced','expert':'advanced','extreme':'advanced','freeride':'freeride'}
out=[]
for k,(name,region,cc) in N.items():
    ps=[];ls=[]
    for f in P:
        p=f['properties']
        if p['resort']!=k: continue
        c=[[round(a,5),round(b,5),round(ele(a,b))] for a,b in f['c']]; 
        if c[0][2]<c[-1][2]-8: c=c[::-1]
        ps.append({'n':p['tags'].get('ref') or p['name'] or '','d':DIFF.get(p['tags'].get('piste:difficulty'),'easy' if p['class']=='connection' else 'unknown'),'c':c})
    for f in L:
        p=f['properties']
        if p['resort']!=k: continue
        c=[[round(a,5),round(b,5),round(ele(a,b))] for a,b in f['c']]
        if c[0][2]>c[-1][2]: c=c[::-1]
        cap=p['tags'].get('aerialway:occupancy'); ls.append({'n':p['name'] or '','t':p['class'],**({'o':int(cap)} if cap and cap.isdigit() else {}),'c':c})
    A=[q for x in ps+ls for q in x['c']]; lo=sorted(q[0] for q in A); la=sorted(q[1] for q in A)
    out.append({'id':k,'name':name,'region':region,'country':cc,'lat':round(la[len(la)//2],5),'lon':round(lo[len(lo)//2],5),'bbox':[lo[0],la[0],lo[-1],la[-1]],'top':max(q[2] for q in A),'bottom':min(q[2] for q in A),'pistes':ps,'lifts':ls})
    print(k,len(ps),len(ls),out[-1]['bottom'],out[-1]['top'])
p=f'{HERE}/../../assets/data/resorts.json'; json.dump(out,open(p,'w'),ensure_ascii=False,separators=(',',':')); print(os.path.getsize(p)//1024,'kB')
