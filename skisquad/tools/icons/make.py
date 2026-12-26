"""Generuje ikony aplikacji (własny znak: dwa szczyty). Uruchom: python3 tools/icons/make.py"""
import pathlib
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
O = pathlib.Path(__file__).resolve().parents[2] / 'assets/icon'; O.mkdir(exist_ok=True)
S = 4
def bez(p0, p1, p2, n=14):
    t = np.linspace(0, 1, n)[:, None]; return ((1-t)**2*np.array(p0) + 2*t*(1-t)*np.array(p1) + t**2*np.array(p2)).tolist()
A = [[0, 40], *bez([23, 5.5], [27, -.5], [31, 5.5]), [35.8, 12.6], [18, 40]]
B = [[24, 40], *bez([42.6, 12], [46.6, 6], [50.6, 12]), [70, 40], [54, 40], [45.4, 27.6], [37, 40]]
def mark(size, w, color, dy=0.0):
    im = Image.new('RGBA', (size*S, size*S)); d = ImageDraw.Draw(im); k = w*S/70; ox = (size*S-70*k)/2; oy = (size*S-39*k)/2-1.5*k+dy*size*S
    for p in (A, B): d.polygon([(ox+x*k, oy+y*k) for x, y in p], fill=color)
    return im.resize((size, size), Image.LANCZOS)
def bg(n):
    y = np.linspace(0, 1, n)[:, None, None]; x = np.linspace(0, 1, n)[None, :, None]; c = [np.array(v, float) for v in ((22, 78, 117), (0, 102, 255), (48, 169, 223))]
    t = np.clip(y*.75+x*.25, 0, 1); a = np.where(t < .55, c[0]+(c[1]-c[0])*t/.55, c[1]+(c[2]-c[1])*(t-.55)/.45)
    return Image.fromarray(np.broadcast_to(a, (n, n, 3)).astype('uint8')).convert('RGBA')
ic = bg(1024); sh = mark(1024, 640, (5, 30, 70, 120), .012).filter(ImageFilter.GaussianBlur(16)); ic.alpha_composite(sh); ic.alpha_composite(mark(1024, 640, (255, 255, 255, 255))); ic.convert('RGB').save(O/'icon.png')
mark(1024, 460, (255, 255, 255, 255)).save(O/'adaptive.png'); mark(1024, 460, (255, 255, 255, 255)).save(O/'mono.png'); mark(512, 460, (255, 255, 255, 255)).save(O/'splash.png'); mark(96, 80, (255, 255, 255, 255)).save(O/'notification.png'); ic.resize((64, 64), Image.LANCZOS).save(O/'favicon.png')
