#!/usr/bin/env python3
"""Test aplikacji na symulatorze iPhone'a (macOS + Maestro): start, ekrany, nagrywanie GPS w tle, odzyskanie po zabiciu procesu.
Symulator nie podaje wysokości, więc wykrywanie zjazdów sprawdzają testy algorytmów i emulator Androida.
Użycie: python3 tests/ios/smoke.py SkiSquad.app"""
import glob, json, os, re, sqlite3, subprocess, sys, tempfile, time
PKG, OUT, notes = 'app.skisquad.mobile', os.environ.get('SHOTS', 'shots'), []
os.makedirs(OUT, exist_ok=True)
plain = lambda t: re.sub(r'[^\n]*\r', '', t)
def run(*a, check=True, timeout=240):
    r = subprocess.run(a, capture_output=True, text=True, timeout=timeout)
    if check and r.returncode: raise RuntimeError(' '.join(a)[:120] + ': ' + plain(r.stdout + r.stderr)[-6000:])
    return r.stdout
sim = lambda *a, **k: run('xcrun', 'simctl', *a, **k)
def say(t): notes.append(t); print('✓', t, flush=True)
def flow(name, *steps):
    f = tempfile.NamedTemporaryFile('w', suffix='.yaml', delete=False); f.write(f'appId: {PKG}\n---\n' + '\n'.join('- ' + s for s in steps) + '\n'); f.close()
    try:
        for k in range(3):
            try: return plain(run('maestro', 'test', f.name, timeout=900))
            except RuntimeError as e:
                # sterownik Maestro nie wstał: żaden krok jeszcze się nie wykonał, więc powtórka niczego nie ukrywa
                if 'IOSDriverTimeoutException' not in str(e) or k == 2: raise
                print(f'sterownik Maestro nie wstał na czas (próba {k + 1})', flush=True)
    finally: sim('io', 'booted', 'screenshot', f'{OUT}/{name}.png', check=False)
see = lambda t: f'extendedWaitUntil: {{visible: ".*{t}.*", timeout: 60000}}'
tap = lambda t: f'tapOn: "{t}"'
# pasek zakładek: pełne dopasowanie nazwy i ponowienie, gdy ekran jeszcze się rysuje
tab = lambda t: f'tapOn: {{text: "^{t}$", retryTapIfNoChange: true, waitToSettleTimeoutMs: 3000}}'
def tabs(*items):
    """Pierwsze dotknięcie po starcie sesji Maestro bywa gubione, bo sterownik dopiero przejmuje ekran. Dlatego jedna sesja na wszystkie
    zakładki i ponowienie wewnątrz niej, dopóki nie widać skutku. Liczba dotknięć trafia do wyniku."""
    steps = []
    for name, text in items:
        steps += [f'repeat: {{times: 4, while: {{notVisible: ".*{text}.*"}}, commands: [{{{tab(name)}}}, {{extendedWaitUntil: {{visible: ".*{text}.*", timeout: 10000, optional: true}}}}]}}', see(text)]
    out = flow('02-ekrany', *steps)
    return ', '.join(f'{n} {len(re.findall(rf"Tap on .?.?{n}.*COMPLETED", out))}' for n, _ in items)
def db(sql, *a):
    path = glob.glob(sim('get_app_container', 'booted', PKG, 'data').strip() + '/**/skisquad-demo.db', recursive=True)[0]
    c = sqlite3.connect(path, timeout=10); r = c.execute(sql, a).fetchall(); c.close(); return r

def main(app):
    sim('install', 'booted', app); sim('privacy', 'booted', 'grant', 'location', PKG); sim('location', 'booted', 'set', '49.38463,20.08090')
    flow('01-start', 'launchApp', see('Zaloguj się'), 'scrollUntilVisible: {element: "Uruchom tryb demo", direction: DOWN}', tap('Uruchom tryb demo'), see('Rozpocznij jazdę'))
    say('aplikacja uruchamia się na iOS, tryb demo działa')
    k = tabs(('Mapa', 'Warstwy mapy'), ('Ranking', 'Maksymalna prędkość'), ('Profil', 'Historia zjazdów'))
    say(f'zakładki Mapa, Ranking i Profil otwierają się (dotknięcia: {k})')
    # przełącznik jest w pierwszej karcie ekranu; przewijanie „do środka” potrafiło go minąć
    flow('03-gps', 'scrollUntilVisible: {element: "Ustawienia", direction: DOWN}', tap('Ustawienia'), see('Używaj prawdziwego GPS'), 'waitForAnimationToEnd: {timeout: 3000}', 'tapOn: {text: "Używaj prawdziwego GPS", index: 1}', 'stopApp', 'launchApp', see('Rozpocznij jazdę'))
    began = int(time.time() * 1000)
    pts = json.load(open(os.path.join(os.path.dirname(__file__), '../android/trasa.json')))
    way = [p for i, p in enumerate(pts) if i % 4 == 0 and p[4] > 2]
    # zrzut tuż po dotknięciu: komunikat o błędzie znika po kilku sekundach
    # symulator gubi czasem dotknięcie; mapa stale się rusza, więc Maestro nie widzi, że nic się nie stało – sprawdzamy skutek
    for k in range(1, 5):
        flow(f'04a-po-dotknieciu-{k}', tap('^Rozpocznij jazdę$'))
        try: flow('04-jazda', 'extendedWaitUntil: {visible: ".*Zakończ.*", timeout: 12000}', 'assertNotVisible: "Symulator GPS"'); break
        except RuntimeError:
            if k == 4: raise
    say(f'jazda rusza (dotknięcie nr {k})')
    # przykładowa jazda demo „dziś 8:36” leży przed południem w przyszłości – to nie jest nagranie z tego testu
    sid = db("select id from sessions where id not like 'demo-h%' and started_at>? order by started_at desc limit 1", began - 5000)[0][0]
    flow('05-w-tle', 'pressKey: home'); time.sleep(3)
    t0 = int(time.time() * 1000); sim('location', 'booted', 'start', '--speed=10', '--interval=1', *[f'{p[1]},{p[2]}' for p in way]); time.sleep(60)
    t1 = int(time.time() * 1000); ts = [r[0] for r in db('select t from points where session_id=? and t between ? and ? order by t', sid, t0, t1)]
    gap = max((b - a for a, b in zip(ts, ts[1:])), default=10**9) / 1000
    say(f'aplikacja w tle na iOS: {len(ts)} pomiarów w {round((t1 - t0) / 1000)} s, największa przerwa {gap:.0f} s')
    assert len(ts) > 24, 'za mało pomiarów w tle'
    n = db('select count(*) from points where session_id=?', sid)[0][0]; sim('terminate', 'booted', PKG)
    flow('06-odzyskiwanie', 'launchApp: {stopApp: false}', see('Wróć do jazdy'), tap('Wróć do jazdy'), see('Pauza'), 'longPressOn: "^Zakończ$"'); time.sleep(5)
    assert json.loads(db('select json from sessions where id=?', sid)[0][0])['status'] == 'finished', 'jazda nie została zapisana'
    assert db('select count(*) from points where session_id=?', sid)[0][0] >= n, 'utracono pomiary'
    say('po zabiciu procesu jazda została odzyskana i zapisana')

err = None
try: main(sys.argv[1])
except Exception as e:
    err = f'{type(e).__name__}: {e}'
    print('DZIENNIK', sim('spawn', 'booted', 'log', 'show', '--info', '--last', '6m', '--style', 'compact', '--predicate', 'process == "SkiSquad" AND (eventMessage CONTAINS "[gps]" OR subsystem == "com.apple.locationd.Core" OR messageType >= 16)', check=False)[-7000:], flush=True)
    try: print('PUNKTY', db('select count(*), min(t), max(t) from points where t>?', int(time.time() * 1000) - 1800000), 'teraz', int(time.time() * 1000), flush=True)
    except Exception as x: print('PUNKTY', x)
    print('HIERARCHIA', re.sub(r'\s+', ' ', run('maestro', 'hierarchy', check=False))[:14000])
    # rozróżnia błąd testu od martwego paska zakładek
    try: flow('98-dotyk-w-zakladke', 'tapOn: {point: "30%,91%"}', 'waitForAnimationToEnd: {timeout: 4000}')
    except Exception as x: err += f'\nDOTYK: {x}'[:300]
    sim('io', 'booted', 'screenshot', f'{OUT}/99-blad.png', check=False)
    err += '\nLOG ' + sim('spawn', 'booted', 'log', 'show', '--last', '3m', '--style', 'compact', '--predicate', 'process == "SkiSquad" AND messageType >= 16', check=False)[-1800:]
clean = lambda t: t.replace('%', '%25').replace('\r', '').replace('\n', '%0A')
print('::notice title=Symulator iPhone::' + clean('\n'.join(notes) or 'brak wyników'))
if err: print('::error title=Symulator iPhone::' + clean(err)); sys.exit(1)
