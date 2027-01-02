"""Renderer panoram SkiSquad: prawdziwy model wysokości (AWS Terrain Tiles) -> ośnieżone zdjęcio-podobne widoki.
Użycie: python3 render.py header|bialka   (wymaga numpy, numba, scipy, pillow, shapely)
Dane wejściowe w $DEM_DIR (kafelki terrarium złożone do h12.npy/h14.npy), $OV_DIR (Overture/OSM GeoJSON)."""
import sys, os, json, math, numpy as np
from numba import njit, prange
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import gaussian_filter, map_coordinates
DEM=os.environ.get('DEM_DIR','.'); OV=os.environ.get('OV_DIR','.')
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../../assets/img'); os.makedirs(OUT,exist_ok=True)
R=6371008.8

def merc(lat,lon,z):
    n=256*2**z; return (lon+180)/360*n, (1-np.arcsinh(np.tan(np.radians(lat)))/math.pi)/2*n

class Terrain:
    """Teren w lokalnym układzie metrycznym (x=wschód, y=północ) wokół lat0/lon0."""
    def __init__(s,lat0,lon0,layers):
        s.lat0,s.lon0=lat0,lon0; s.kx=math.radians(1)*R*math.cos(math.radians(lat0)); s.ky=math.radians(1)*R
        s.g=[]
        for z,x0,y0,half,res,cx,cy in layers:
            H=np.load(f'{DEM}/h{z}.npy').astype(np.float32); n=int(2*half/res)
            xs=cx-half+np.arange(n)*res; ys=cy-half+np.arange(n)*res
            X,Y=np.meshgrid(xs,ys); mx,my=merc(lat0+Y/s.ky,lon0+X/s.kx,z)
            h=map_coordinates(H,[my-y0*256-.5,mx-x0*256-.5],order=3,mode='nearest').astype(np.float32)
            s.g.append((h,cx-half,cy-half,res))
    def ll(s,lat,lon): return (np.asarray(lon)-s.lon0)*s.kx,(np.asarray(lat)-s.lat0)*s.ky

def fbm(n,oct,seed,p=.5,ridge=False):
    r=np.random.default_rng(seed); out=np.zeros((n,n),np.float32); a=1
    for o in range(oct):
        k=2**(o+2)
        if k>n: break
        g=r.standard_normal((k+3,k+3)).astype(np.float32); c=np.linspace(1,k+1,n)
        v=map_coordinates(g,np.meshgrid(c,c,indexing='ij'),order=3)
        out+=a*(1-2*np.abs(v) if ridge else v); a*=p
    return out

@njit(fastmath=True)
def samp(h,x0,y0,res,x,y):
    fx=(x-x0)/res; fy=(y-y0)/res; n=h.shape[0]
    if fx<0 or fy<0 or fx>=n-1.01 or fy>=n-1.01: return -1e4
    i=int(fy); j=int(fx); a=fx-j; b=fy-i
    return (h[i,j]*(1-a)+h[i,j+1]*a)*(1-b)+(h[i+1,j]*(1-a)+h[i+1,j+1]*a)*b

@njit(parallel=True,fastmath=True)
def march(W,H,cam,fwd,right,up,f,cx,cy,hn,nx0,ny0,nres,hf,fx0,fy0,fres,maxd,nearstep):
    D=np.full((H,W),np.float32(1e9))
    for i in prange(H):
        for j in range(W):
            dx=(j+.5-cx)/f; dy=-(i+.5-cy)/f
            r0=fwd[0]+dx*right[0]+dy*up[0]; r1=fwd[1]+dx*right[1]+dy*up[1]; r2=fwd[2]+dx*right[2]+dy*up[2]
            t=60.; prev=t; hit=False
            while t<maxd:
                x=cam[0]+t*r0; y=cam[1]+t*r1; z=cam[2]+t*r2
                h=samp(hn,nx0,ny0,nres,x,y)
                if h<-9e3: h=samp(hf,fx0,fy0,fres,x,y)
                d=z-h
                if d<0: hit=True; break
                prev=t; t+=max(nearstep+t*.0006,d*.32)
                if r2>0 and z>9000: break
            if hit:
                a=prev;b=t
                for _ in range(12):
                    m=(a+b)/2; x=cam[0]+m*r0; y=cam[1]+m*r1; z=cam[2]+m*r2
                    h=samp(hn,nx0,ny0,nres,x,y)
                    if h<-9e3: h=samp(hf,fx0,fy0,fres,x,y)
                    if z<h: b=m
                    else: a=m
                D[i,j]=(a+b)/2
    return D

@njit(parallel=True,fastmath=True)
def shadow(h,res,sx,sy,sz,maxs):
    n=h.shape[0]; S=np.ones((n,n),np.float32)
    for i in prange(n):
        for j in range(n):
            t=res*2; m=1.
            while t<maxs:
                x=j+t*sx/res; y=i+t*sy/res
                if x<0 or y<0 or x>=n-1 or y>=n-1: break
                d=h[i,j]+t*sz-h[int(y),int(x)]
                m=min(m,.5+d/(t*.05+4)*.5)
                if m<=0: m=0.; break
                t+=res*1.0+t*.02
            S[i,j]=m
    return S

def camera(pos,bearing,pitch,fov,W,H,cyf=.5):
    b,p=math.radians(bearing),math.radians(pitch)
    fwd=np.array([math.sin(b)*math.cos(p),math.cos(b)*math.cos(p),math.sin(p)]); right=np.array([math.cos(b),-math.sin(b),0.]); up=np.cross(right,fwd)
    return dict(pos=np.array(pos,float),fwd=fwd,right=right,up=up,f=W/2/math.tan(math.radians(fov)/2),cx=W/2,cy=H*cyf,W=W,H=H)

def project(c,x,y,z):
    d=np.stack([np.asarray(x)-c['pos'][0],np.asarray(y)-c['pos'][1],np.asarray(z)-c['pos'][2]],-1); w=d@c['fwd']
    return c['cx']+c['f']*(d@c['right'])/w, c['cy']-c['f']*(d@c['up'])/w, w

def look(g,X,Y,arr): 
    h,x0,y0,res=g; return map_coordinates(arr,[(Y-y0)/res,(X-x0)/res],order=1,mode='nearest')

def surface(g,sun,seed,rockslope=1.05,ambient=(.40,.60,.88),rockamt=1.):
    h,x0,y0,res=g; gy,gx=np.gradient(h,res); sl=np.hypot(gx,gy); nn=np.sqrt(sl**2+1)
    lam=np.clip((-gx*sun[0]-gy*sun[1]+sun[2])/nn,0,1); S=gaussian_filter(shadow(h,res,*sun,6000.),.6)
    n=h.shape[0]; N=fbm(n,9,seed,.62); curv=gaussian_filter(h,3)-h
    rock=np.clip((sl+N*.13+np.clip(-curv,-6,6)*.035-rockslope)/.22,0,1)*rockamt
    sky=np.clip(1/nn,0,1)*.55+.45; ao=np.clip(1-np.clip(gaussian_filter(h,10/res*4)-h,0,60)/110,.45,1)
    lit=(lam*S)[...,None]*np.array([1.02,.97,.90])*.95; amb=(sky*ao)[...,None]*np.array(ambient)*.60
    snow=np.array([.97,.985,1.])*(lit+amb); rk=np.array([.24,.27,.33])*(lit*1.1+amb*1.05)*(1+N[...,None]*.10)
    return (snow*(1-rock[...,None])+rk*rock[...,None]).astype(np.float32)

def compose(c,terr,cols,sky_top,sky_hor,haze,hazed,floor=0.):
    n,f=terr; W,H=c['W'],c['H']
    D=march(W,H,c['pos'],c['fwd'],c['right'],c['up'],c['f'],c['cx'],c['cy'],n[0],n[1],n[2],n[3],f[0],f[1],f[2],f[3],42000.,n[3]*.35)
    jj,ii=np.meshgrid(np.arange(W)+.5,np.arange(H)+.5); dx=(jj-c['cx'])/c['f']; dy=-(ii-c['cy'])/c['f']
    r=c['fwd']+dx[...,None]*c['right']+dy[...,None]*c['up']; hit=D<1e8; T=np.where(hit,D,0)
    X=c['pos'][0]+T*r[...,0]; Y=c['pos'][1]+T*r[...,1]
    el=np.degrees(np.arctan2(r[...,2],np.hypot(r[...,0],r[...,1])))
    t=np.clip((el-0)/22,0,1)[...,None]**.75; img=np.array(sky_hor)*(1-t)+np.array(sky_top)*t
    inn=(X>n[1])&(X<n[1]+(n[0].shape[1]-2)*n[3])&(Y>n[2])&(Y<n[2]+(n[0].shape[0]-2)*n[3])
    for g,col,m in((f,cols[1],hit&~inn),(n,cols[0],hit&inn)):
        for k in range(3): img[...,k][m]=look(g,X[m],Y[m],col[...,k])
    hz=(1-np.exp(-np.clip(T-floor,0,None)/hazed))[...,None]; img=np.where(hit[...,None],img*(1-hz)+np.array(haze)*hz,img)
    return img,D

def save(img,name,down=2,q=86):
    im=Image.fromarray((np.clip(img,0,1)**(1/1.12)*255).astype('uint8')); im=im.resize((im.width//down,im.height//down),Image.LANCZOS)
    im=im.filter(ImageFilter.UnsharpMask(1.2,60,2)); im.save(f'{OUT}/{name}',quality=q,optimize=True,progressive=True); print(name,im.size,os.path.getsize(f'{OUT}/{name}')//1024,'kB'); return im

def sprites():
    out=[]
    r=np.random.default_rng(5)
    for k in range(10):
        W,H=48,96; im=Image.new('RGBA',(W,H),(0,0,0,0)); d=ImageDraw.Draw(im); tiers=9
        for t in range(tiers):
            y=6+t*(H-14)/tiers; w=(t+1.2)/tiers*W*.46*r.uniform(.85,1.1); hh=(H-14)/tiers*1.9
            pts=[(W/2,y)]+[(W/2+s*w*q+r.uniform(-1,1),y+hh*(.55+.45*q)+r.uniform(-1.5,1.5)) for s,q in((1,.5),(1,1),(1,.55),(-1,.55),(-1,1),(-1,.5))]
            d.polygon(pts,fill=(int(14+t*2),int(48+t*3),int(74+t*3),255))
        for t in range(tiers):
            y=6+t*(H-14)/tiers; w=(t+1.2)/tiers*W*.46; hh=(H-14)/tiers
            for s in(-1,1):
                a=135 if s>0 else 25
                d.polygon([(W/2,y),(W/2+s*w*.80,y+hh*1.2+r.uniform(-1,1)),(W/2+s*w*.42,y+hh*.95),(W/2,y+hh*.42)],fill=(205,228,245,a))
        out.append(im.filter(ImageFilter.GaussianBlur(.6)))
    return out

def header():
    T=Terrain(49.20,20.09,[(12,2273,1400,7600,7.,-300,-1100),(12,2273,1400,20000,40.,0,0)])
    h,x0,y0,res=T.g[0]; n=h.shape[0]; gy,gx=np.gradient(h,res); sl=np.hypot(gx,gy)
    w=np.clip(sl-.15,0,1.2); h=h+fbm(n,9,3,.62,True)*w*17+fbm(n,9,77,.78)*w*5.5; z0=1000
    ex=1.28; h=(h-z0)*ex+z0; T.g[0]=(h.astype(np.float32),x0,y0,res); hf,a,b,r_=T.g[1]; T.g[1]=(((hf-z0)*ex+z0).astype(np.float32),a,b,r_)
    s=np.array([-.80,.18,.42]); s/=np.linalg.norm(s)
    cols=[surface(T.g[0],s,1,.98),surface(T.g[1],s,2,1.0)]
    W,H=2600,1500; c=camera((-500,7000,2350),178,-2.5,47,W,H,.50)
    img,D=compose(c,T.g,cols,(.10,.33,.55),(.62,.82,.95),(.62,.81,.94),19000.,3500)
    hit=(D<1e8)[...,None]; img=np.where(hit,np.clip(img*.93,0,1)**1.22,img)
    save(img,'tatry.jpg')

def bialka(preview=False):
    lat0,lon0=49.385,20.088
    T=Terrain(lat0,lon0,[(14,9105,5597,2600,4.,900,300),(12,2273,1400,24000,30.,0,-14000)])
    ex=1.75; z0=700
    raw=T.g[0]; near=(raw[0]-z0)*ex+z0
    N=fbm(near.shape[0],8,8,.55); near=near+N*.7
    T.g[0]=(near.astype(np.float32),*raw[1:]); hf=T.g[1]; far=np.where(hf[0]>z0,(hf[0]-z0)*1.75+z0,hf[0]); T.g[1]=(far.astype(np.float32),*hf[1:])
    n=near.shape[0]; res=raw[3]
    def mask(feats,width=0):
        im=Image.new('L',(n,n),0); d=ImageDraw.Draw(im)
        for f in feats:
            g=f['geometry']; polys=[g['coordinates']] if g['type']=='Polygon' else (g['coordinates'] if g['type']=='MultiPolygon' else [])
            for p in polys:
                for k,ring in enumerate(p):
                    a=np.array(ring); x,y=T.ll(a[:,1],a[:,0]); d.polygon(list(zip((x-raw[1])/res,(y-raw[2])/res)),fill=0 if k else 255)
            if g['type']=='LineString' and width:
                a=np.array(g['coordinates']); x,y=T.ll(a[:,1],a[:,0]); d.line(list(zip((x-raw[1])/res,(y-raw[2])/res)),fill=255,width=int(width/res))
        return np.asarray(im)/255.
    F=lambda t:json.load(open(f'{OV}/ov_{t}.json'))['features']
    land=[f for f in F('land') if f['properties']['subtype']=='forest']; lu=[f for f in F('land_use') if f['properties']['subtype']=='winter_sports']; li=[f for f in F('infrastructure') if f['properties']['subtype']=='aerialway']
    forest=mask(land); piste=np.maximum(mask([f for f in lu if f['properties']['class'] in('downhill','connection')],38),mask(li,14)); forest=forest*(piste<.5)
    s=np.array([-.55,.55,.62]); s/=np.linalg.norm(s)
    cn=surface(T.g[0],s,4,9.,rockamt=0); cf=surface(T.g[1],s,2,1.55)
    pm=gaussian_filter(piste,1.0)[...,None]; tone=(.90+N*.026)[...,None]; cn=cn*tone*(1-pm)+np.minimum(cn*.98+.05,1.03)*pm
    # poza przygotowaną trasą: miękkie zaspy; pod lasem ciemniej
    fm=gaussian_filter(forest,1.2)[...,None]; cn=cn*(1-.62*fm)+np.array([.09,.20,.32])*.62*fm
    # dalekie stoki: ciemne pasma lasu
    gy,gx=np.gradient(hf[0],hf[3]); nf=fbm(hf[0].shape[0],8,12,.6); ff=np.clip((nf+.35-np.clip((hf[0]-1450)/150,0,3)*1.4)*1.6,0,1)*np.clip((hf[0]-720)/60,0,1); cf=cf*(1-.62*ff[...,None])+np.array([.16,.30,.45])*.62*ff[...,None]
    W,H=1800,2800; cam=dict(pos=(1330,1690,1680),bearing=225,pitch=-19.5,fov=45)
    c=camera(cam['pos'],cam['bearing'],cam['pitch'],cam['fov'],W,H,.5)
    img,D=compose(c,T.g,(cn.astype(np.float32),cf.astype(np.float32)),(.14,.38,.60),(.66,.85,.96),(.72,.87,.96),17000.,1800)
    # drzewa jako billboardy z testem głębokości
    r=np.random.default_rng(2); st=9.
    gx_,gy_=np.meshgrid(np.arange(raw[1],raw[1]+n*res,st),np.arange(raw[2],raw[2]+n*res,st)); px=gx_.ravel()+r.normal(0,5,gx_.size); py=gy_.ravel()+r.normal(0,5,gx_.size)
    fo=look(T.g[0],px,py,forest.astype(np.float32)); sc=look(T.g[0],px,py,(np.clip(fbm(n,8,31,.6)-.95,0,1)*(piste<.5)).astype(np.float32))
    k=((fo>.5)&(r.random(px.size)<.86))|(r.random(px.size)<sc*.30); px,py=px[k],py[k]; pz=look(T.g[0],px,py,T.g[0][0]); u,v,w=project(c,px,py,pz)
    ok=(w>200)&(u>-40)&(u<W+40)&(v>0)&(v<H+80); px,py,pz,u,v,w=[a[ok] for a in(px,py,pz,u,v,w)]
    img=np.where((D<1e8)[...,None],np.clip(img,0,1)**1.18,img)
    im=Image.fromarray((np.clip(img,0,1)*255).astype('uint8')).convert('RGB'); sp=sprites(); cache={}
    o=np.argsort(-w); hts=np.clip(r.normal(25,6,len(w)),10,42); kind=r.integers(0,10,len(w)); cnt=0
    dd=np.linalg.norm(np.stack([px,py,pz],-1)-c['pos'],axis=1)
    for q in o:
        ui,vi=int(u[q]),int(v[q]); vt=int(v[q]-c['f']*hts[q]*.6/w[q])
        if not(0<=ui<W and 0<=vt<H): continue
        dv=D[min(max(vt,0),H-1),ui]*1.0
        if dv<w[q]*.985: continue
        hp=max(4,int(c['f']*hts[q]/w[q])); key=(kind[q],hp)
        if key not in cache: cache[key]=sp[kind[q]].resize((max(2,hp//2),hp),Image.LANCZOS)
        im.paste(cache[key],(ui-cache[key].width//2,vi-hp+1),cache[key]); cnt+=1
    print('drzew',cnt)
    img=np.asarray(im)/255.
    save(img,'bialka-panorama.jpg',2,84)
    # siatka wysokości + kamera dla aplikacji
    G=64; bx=(20.060,49.365,20.112,49.402); la=np.linspace(bx[1],bx[3],G); lo=np.linspace(bx[0],bx[2],G); LO,LA=np.meshgrid(lo,la); X,Y=T.ll(LA,LO)
    grid=look(raw,X.ravel(),Y.ravel(),raw[0])
    json.dump(dict(lat0=lat0,lon0=lon0,kx=T.kx,ky=T.ky,exaggeration=ex,z0=z0,camera=dict(cam,cyf=.5),width=W//2,height=H//2,bbox=bx,grid=G,elev=[round(float(v),1) for v in grid]),open(f'{OUT}/../data/bialka-camera.json','w'),separators=(',',':'))

if __name__=='__main__':
    os.makedirs(f'{OUT}/../data',exist_ok=True); globals()[sys.argv[1]]()
