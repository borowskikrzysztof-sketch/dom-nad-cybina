#!/usr/bin/env python3
"""Zamienia dist/ w podgląd działający pod dowolnym adresem i w ramce (ścieżki względne, router startuje od /).
Użycie: python3 tools/web-preview.py dist KATALOG_WYJŚCIOWY"""
import base64, pathlib, re, shutil, sys
src, out = map(pathlib.Path, sys.argv[1:3]); names = {}
files = sorted(f for f in src.rglob('*') if f.is_file() and f.suffix in ('.js', '.ttf', '.png', '.jpg')); targets, inline = {}, {}
for f in files:
    key = '/' + f.relative_to(src).as_posix()
    if f.suffix == '.png': inline[key] = 'data:image/png;base64,' + base64.b64encode(f.read_bytes()).decode()
    else: names[key] = n = f'a/{len(names)}{f.suffix}'; targets[f] = out / n
(out / 'a').mkdir(parents=True, exist_ok=True)
def fix(t):
    for a, b in names.items(): t = t.replace(f'"{a}"', f'(window.__BASE__+"{b}")')
    for a, b in inline.items(): t = t.replace(f'"{a}"', f'"{b}"')
    return t
for f, t in targets.items(): t.write_text(fix(f.read_text())) if f.suffix == '.js' else shutil.copy(f, t)
html = (src / 'index.html').read_text(); scripts = [names[x] for x in re.findall(r'<script src="([^"]+)"', html)]
html = re.sub(r'<script src=.*?</script>', '', html); html = re.sub(r'<link rel="icon"[^>]*>', '', html).replace('lang="en"', 'lang="pl"')
html = html.replace('</title>', '</title>\n<meta name="claude:search" content="Klikalny podgląd aplikacji mobilnej SkiSquad na narty: ekran startowy, mapa ekipy, prędkościomierz, rankingi i profil w lodowym stylu. Dane i osoby są fikcyjne.">', 1)
html = html.replace('</body>', '<script>window.__BASE__=new URL(".",document.baseURI).href;try{history.replaceState(null,"","/")}catch(e){}\nfor(const s of ' + repr(scripts) + '){const e=document.createElement("script");e.src=window.__BASE__+s;e.async=false;document.body.append(e)}</script></body>')
(out / 'index.html').write_text(html)
