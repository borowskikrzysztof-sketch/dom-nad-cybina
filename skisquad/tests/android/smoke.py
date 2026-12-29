#!/usr/bin/env python3
"""Test prawdziwego APK na emulatorze Androida (obraz google_apis, adb root).
Sprawdza start aplikacji, ekrany, nagrywanie GPS przy wygaszonym ekranie i odzyskanie jazdy po zabiciu procesu.
Użycie: python3 tests/android/smoke.py app.apk"""
import json, os, re, sqlite3, subprocess, sys, tempfile, time
import xml.etree.ElementTree as ET

PKG, OUT = 'app.skisquad.mobile', os.environ.get('SHOTS', 'shots')
os.makedirs(OUT, exist_ok=True)
notes = []

def adb(*a, check=True, binary=False, timeout=90):
    r = subprocess.run(['adb', *a], capture_output=True, timeout=timeout)
    if check and r.returncode: raise RuntimeError(f"adb {' '.join(a)}: {r.stderr.decode()[:300]}")
    return r.stdout if binary else r.stdout.decode('utf8', 'replace')
sh = lambda c, **k: adb('shell', c, **k)
def shot(name): open(f'{OUT}/{name}.png', 'wb').write(adb('exec-out', 'screencap', '-p', binary=True))
def say(t): notes.append(t); print('✓', t, flush=True)

last_dump = ''
def ui():
    global last_dump
    last_dump = sh('uiautomator dump /sdcard/ui.xml 2>&1', check=False).strip()
    try: root = ET.fromstring(sh('cat /sdcard/ui.xml', check=False).strip())
    except ET.ParseError: return []
    sh('rm -f /sdcard/ui.xml', check=False)
    out = []
    for n in root.iter('node'):
        t = n.get('content-desc') or n.get('text')
        if t: x1, y1, x2, y2 = map(int, re.findall(r'-?\d+', n.get('bounds'))); out.append((t, (x1 + x2) // 2, (y1 + y2) // 2, n.get('checked')))
    return out
def find(rx, timeout=60, scroll=False):
    end, seen = time.time() + timeout, []
    while time.time() < end:
        seen = ui()
        for n in seen:
            if re.search(rx, n[0]) and n[2] > 0: return n
        if scroll: sh('input swipe 500 1500 500 900 300')
        time.sleep(1)
    raise AssertionError(f'brak „{rx}”; na ekranie: ' + (' | '.join(n[0] for n in seen)[:900] or f'(pusto; uiautomator: {last_dump[:300]})'))
def tap(rx, **k): n = find(rx, **k); sh(f'input tap {n[1]} {n[2]}'); return n
def switch_on(rx):
    """Tytuł wiersza i przełącznik mają tę samą nazwę: przełącznik to element wysunięty najbardziej w prawo."""
    find(rx, scroll=True); time.sleep(1); seen = []
    for _ in range(4):
        seen = [n for n in ui() if re.search(rx, n[0])]
        if any(n[3] == 'true' for n in seen): return
        n = max(seen, key=lambda q: q[1]); sh(f'input tap {n[1]} {n[2]}'); time.sleep(2)
    raise AssertionError(f'przełącznik „{rx}” się nie włączył: {seen}')
def link(path): sh(f"am start -W -a android.intent.action.VIEW -d 'skisquad:///{path}' {PKG}")
def alive():
    p = sh(f'pidof {PKG}', check=False).strip()
    if not p: raise AssertionError('proces aplikacji nie działa')
    return p

def db(sql, *args):
    with tempfile.TemporaryDirectory() as d:
        for s in ('', '-wal'):
            adb('pull', f'/data/data/{PKG}/files/SQLite/skisquad-demo.db{s}', f'{d}/x.db{s}', check=False)
        c = sqlite3.connect(f'{d}/x.db'); r = c.execute(sql, args).fetchall(); c.close(); return r

def fix(p):
    # Android łączy wysokość z GPS z barometrem; stałe ciśnienie emulatora „zamrażało” wysokość w trakcie zjazdu
    adb('emu', 'sensor', 'set', 'pressure', f'{1013.25 * (1 - p[3] / 44330) ** 5.255:.3f}')
    adb('emu', 'geo', 'fix', str(p[2]), str(p[1]), str(p[3]), '10', f'{p[4] * 1.943844:.2f}')
def drive(points):
    t0 = time.time()
    for p in points:
        time.sleep(max(0, t0 + p[0] - points[0][0] - time.time())); fix(p)

def root(limit=60):
    """adbd restartuje się przy przejściu na root i potrafi zerwać połączenie („closed”), więc liczy się potwierdzony skutek, a nie odpowiedź polecenia."""
    end, err = time.time() + limit, ''
    while time.time() < end:
        r = subprocess.run(['adb', 'root'], capture_output=True, timeout=30); err = (r.stderr + r.stdout).decode('utf8', 'replace').strip(); time.sleep(3)
        try: adb('wait-for-device', timeout=20)
        except subprocess.TimeoutExpired: continue
        if sh('id -u', check=False).strip() == '0': return
    raise RuntimeError(f'emulator nie dał uprawnień root: {err[:300]}')

def screens():
    """Ekrany otwierane z innych ekranów: najpierw element, który ma być widoczny od razu, potem ostatni po przewinięciu.
    Rozciągnięta karta potrafi wypchnąć całą resztę poza ekran, a sam tytuł tego nie wykryje."""
    bad = []
    for path, first, last in [('ekipa/demo-ekipa', '^Zaproś$', 'Opuść ekipę'), ('ekipy', 'Ekipa ICE', 'Zeskanuj kod QR'), ('uczestnik/demo-patrycja', 'Wszystko', 'Dystans'),
                              ('profil-edycja', 'Zmień zdjęcie', '^Zapisz$'), ('wyjazdy', 'Białka Tatrzańska', 'Nowy wyjazd'), ('wyjazd/demo-wyjazd', 'Uczestnicy', 'Podsumowanie wyjazdu'),
                              ('skipassy', 'Portfel', 'Dodaj skipass'), ('osrodek', 'odcinków tras', 'Wszystkie ośrodki'), ('powiadomienia', 'Miejsce spotkania', 'Miejsce spotkania')]:
        link(path)
        try: find(first, 25); shot('10-' + path.replace('/', '-')); find(last, 40, scroll=True); alive()
        except AssertionError as e: shot('10-' + path.replace('/', '-') + '-blad'); bad.append(f'{path}: {str(e)[:350]}')
    assert not bad, 'ekrany z ukrytą treścią: ' + ' || '.join(bad)
    say('ekipa, wyjazdy, profil uczestnika i pozostałe ekrany pokazują całą treść')

system0 = None
def procs(): return sh('echo system=$(pidof system_server) gms=$(pidof com.google.android.gms.persistent) app=$(pidof '+PKG+')').strip()
def main(apk):
    global system0; system0 = procs().split()[0]; print('procesy:', procs(), flush=True)
    root()
    for k in ('window_animation_scale', 'transition_animation_scale', 'animator_duration_scale'): sh(f'settings put global {k} 0')
    sh('settings put secure location_mode 3'); sh('svc power stayon false'); sh('settings put system screen_off_timeout 1800000')
    adb('install', '-g', apk, timeout=240); adb('logcat', '-c')
    sh(f'monkey -p {PKG} -c android.intent.category.LAUNCHER 1')
    # przewijamy dopiero, gdy aplikacja jest na wierzchu – inaczej gest otwiera szufladę Androida
    find('^Zaloguj się$', 120); tap('Uruchom tryb demo', scroll=True)
    start = find('^Rozpocznij jazdę$'); shot('01-start'); say('aplikacja uruchamia się, tryb demo działa')

    screens()
    link('ustawienia'); switch_on('Używaj prawdziwego GPS'); shot('04-ustawienia')
    pts = json.load(open(os.path.join(os.path.dirname(__file__), 'trasa.json')))
    fix(pts[0]); link(''); began = int(time.time() * 1000); tap('^Rozpocznij jazdę$'); time.sleep(4)
    hold = (int(sh('wm size').split()[-1].split('x')[0]) * 3 // 4, start[2])
    assert not [n for n in ui() if 'Symulator GPS' in n[0]], 'nagrywa symulator zamiast prawdziwego GPS'
    svc = sh(f'dumpsys activity services {PKG}')
    assert 'isForeground=true' in svc, 'brak usługi pierwszoplanowej: ' + svc[:400]
    say('nagrywanie działa jako usługa pierwszoplanowa')
    drive([[i, *pts[0][1:]] for i in range(5)])
    # przykładowa jazda demo „dziś 8:36” leży przed południem w przyszłości – to nie jest nagranie z tego testu
    sid = db("select id from sessions where id not like 'demo-h%' and started_at>? order by started_at desc limit 1", began - 5000)[0][0]

    sh('dumpsys battery unplug'); sh('input keyevent KEYCODE_HOME'); sh('input keyevent KEYCODE_SLEEP'); time.sleep(3)
    assert 'mWakefulness=Awake' not in sh('dumpsys power'), 'ekran się nie wygasił'
    print('procesy przed jazdą:', procs(), flush=True); t0 = int(time.time() * 1000)
    drive(pts); t1 = int(time.time() * 1000); time.sleep(3)
    print('procesy po jeździe:', procs(), flush=True)
    ts = [r[0] for r in db('select t from points where session_id=? and t>=? and t<=? order by t', sid, t0, t1)]
    # na postoju filtr 2 m celowo nie budzi aplikacji, więc liczy się tylko czas ruchu (>2 m/s)
    move = [p[0] - pts[0][0] for p in pts if p[4] > 2]; a, b = t0 + move[0] * 1000, t0 + move[-1] * 1000
    inside = [t for t in ts if a <= t <= b + 2000]; edge = [a, *inside, b]
    gap = max(y - x for x, y in zip(edge, edge[1:])) / 1000
    print('odstępy pomiarów [s]:', [round((y - x) / 1000, 1) for x, y in zip([t0, *ts], [*ts, t1])], flush=True)
    say(f'ekran wygaszony, inna aplikacja na wierzchu: {len(inside)} pomiarów w {round((b - a) / 1000)} s ruchu, największa przerwa {gap:.0f} s')
    assert len(inside) >= 0.6 * len(move) and gap <= 6, 'za mało pomiarów przy wygaszonym ekranie'

    before = db('select count(*) from points where session_id=?', sid)[0][0]
    sh(f'am force-stop {PKG}'); sh('dumpsys battery reset'); sh('input keyevent KEYCODE_WAKEUP'); sh('wm dismiss-keyguard'); time.sleep(2)
    sh(f'monkey -p {PKG} -c android.intent.category.LAUNCHER 1')
    # awaria przy starcie bywa losowa, więc zabicie i powrót powtarzamy, gdy GPS cały czas podaje ruch
    # (równy ruch ok. 4 m/s po płaskim od końca trasy – drgania w miejscu Android wygładza i nie wysyła)
    e, step = pts[-1], [0]
    def glide(n): drive([[i, e[1] + (step[0] + i) * 4e-5, e[2], e[3], 4.4] for i in range(n)]); step[0] += n
    for k in range(6):
        time.sleep(1.5); glide(6)
        info = sh(f'dumpsys activity exit-info {PKG}'); assert 'CRASH' not in info, f'aplikacja padła przy uruchomieniu nr {k + 1} po zabiciu'
        if k < 5: sh(f'am force-stop {PKG}'); time.sleep(1); sh(f'monkey -p {PKG} -c android.intent.category.LAUNCHER 1')
    find('Wróć do jazdy', 90); shot('05-odzyskiwanie')
    n = db('select count(*) from points where session_id=?', sid)[0][0]; assert n >= before, 'utracono pomiary'
    assert 'isForeground=true' in sh(f'dumpsys activity services {PKG}'), 'po zabiciu procesu usługa GPS nie wróciła'
    # wraca z miejsca, w którym skończył się ślad: kilka metrów w tę i z powrotem
    glide(12); time.sleep(3)
    more = db('select count(*) from points where session_id=?', sid)[0][0] - n; assert more >= 3, f'po wznowieniu przybyło tylko {more} pomiarów'
    say(f'po zabiciu procesu nagrywanie wraca samo, pomiary zachowane (+{more} nowych)')
    link('jazda'); time.sleep(3); shot('06-jazda')
    sh(f'input swipe {hold[0]} {hold[1]} {hold[0]} {hold[1]} 1800')
    for _ in range(20):
        time.sleep(1); s = json.loads(db('select json from sessions where id=?', sid)[0][0])
        if s['status'] == 'finished': break
    shot('07-po-zakonczeniu'); assert s['status'] == 'finished', 'jazda nie została zakończona'
    runs = [json.loads(r[0]) for r in db('select json from runs where session_id=?', sid)]
    say(f"zapisane zjazdy: {len(runs)} (oczekiwany 1), {', '.join(str(round(r['distance'])) + ' m, maks. ' + str(round(r['maxSpeed'] * 3.6, 1)) + ' km/h' for r in runs)}")
    if len(runs) != 1: print('POMIARY', json.dumps(db('select t,lat,lon,alt,acc,spd,baro from points where session_id=? order by t', sid)), flush=True)
    assert len(runs) == 1, 'zła liczba zjazdów'
    # druga, krótka jazda jak na Redmi: GPS i prędkość dobre, a wysokość przez cały zjazd stoi w miejscu
    link('jazda'); find('Zapisane dzisiaj', 30); shot('08-zapisane-dzisiaj'); began = int(time.time() * 1000); flat = [[*p[:3], pts[0][3], *p[4:]] for p in pts]
    fix(flat[0]); tap('^Rozpocznij jazdę$'); time.sleep(4); drive([[i, *flat[0][1:]] for i in range(5)]); drive(flat); time.sleep(3)
    sid2 = db("select id from sessions where id not like 'demo-h%' and started_at>? order by started_at desc limit 1", began - 2000)[0][0]; assert sid2 != sid
    sh(f'input swipe {hold[0]} {hold[1]} {hold[0]} {hold[1]} 1800')
    for _ in range(20):
        time.sleep(1); s = json.loads(db('select json from sessions where id=?', sid2)[0][0])
        if s['status'] == 'finished': break
    shot('09-zamrozona-wysokosc'); assert s['status'] == 'finished', 'druga jazda nie została zapisana'
    alts = {round(r[0]) for r in db('select alt from points where session_id=? and alt is not null', sid2)}; runs = [json.loads(r[0]) for r in db('select json from runs where session_id=?', sid2)]
    say(f"wysokość zamrożona ({len(alts)} różnych wartości): zapisane zjazdy {len(runs)} (oczekiwany 1), {', '.join(str(round(r['distance'])) + ' m, spadek ' + str(round(r['drop'])) + ' m' for r in runs)}")
    assert len(alts) <= 3 and len(runs) == 1, 'zjazd z zamrożoną wysokością zginął'
    link('ustawienia'); find('Laboratorium GPS'); alive()

    for path, rx in [('mapa', 'Ekipa na stoku'), ('ranking', 'Maksymalna prędkość'), ('profil', 'Krzysztof'), ('historia', 'zjazd'), ('osiagniecia', 'Pierwszy zjazd'), ('symulator', 'Uruchom symulację')]:
        link(path); find(rx); shot('02-' + path); alive()
    say('ekrany Mapa, Ranking, Profil, Historia, Osiągnięcia i Laboratorium otwierają się')
    link('pogoda')
    try: find(r'-?\d+\s?°', 40); say('prognoza Open-Meteo pobrana na żywo')
    except AssertionError as e: notes.append('UWAGA pogoda: ' + str(e)[:300])
    shot('03-pogoda')

if __name__ == '__main__':
    err, crashed = None, False
    try: main(sys.argv[1])
    except Exception as e:
        err = f'{type(e).__name__}: {e}'
        def diag(name, *a):
            try: return f'\n--- {name}\n' + adb(*a, check=False, timeout=25)[-2500:]
            except Exception as x: return f'\n--- {name}: {type(x).__name__}'
        try: now = procs()
        except Exception: now = ''
        crashed = bool(system0 and now and now.split()[0] != system0)
        err += f'\nprocesy: {system0} -> {now}' + diag('GPS', 'shell', f'dumpsys activity services {PKG} | grep -E "isForeground|startRequested|crashCount" | head; dumpsys location | grep -E "{PKG}|last location|ProviderRequest" | head -20')
        print('DZIENNIK\n' + adb('logcat', '-d', '-v', 'time', '-s', 'ReactNativeJS:V', 'TaskService:V', 'TaskManagerUtils:V', 'LocationTaskConsumer:V', 'LocationTaskService:V', 'ReactNative:W', check=False, timeout=25)[-5000:]
              + '\nZADANIA\n' + sh(f'dumpsys jobscheduler {PKG} | grep -vE "^\\s*$" | head -90; am get-standby-bucket {PKG}', check=False)[-7000:], flush=True)
        # dlaczego padł cały system: strażnik (Watchdog), wyjątek czy sygnał – i czy wskazuje na naszą aplikację
        if crashed: print('PADŁ SYSTEM\n' + sh('for t in system_server_watchdog system_server_crash system_server_native_crash SYSTEM_TOMBSTONE; do echo "== $t"; dumpsys dropbox --print $t | head -c 6000; done; '
              'logcat -d -b main,system,crash -v time | grep -E "Watchdog|WATCHDOG|FATAL EXCEPTION IN SYSTEM|Fatal signal|system_server|surfaceflinger|lowmemorykiller" | tail -60', check=False)[-24000:], flush=True)
        crash = adb('logcat', '-b', 'crash', '-d', '-v', 'raw', check=False, timeout=25)
        print('ŚLAD AWARII\n' + crash[-14000:], flush=True); err += '\n--- AWARIA\n' + crash[:1800]
        err += diag('APLIKACJA', 'shell', f'pidof {PKG}; dumpsys activity exit-info {PKG} | head -25; dumpsys activity activities | grep -m3 Resumed') + diag('TOP', 'shell', 'top -b -n 1 -m 8; cat /proc/meminfo | head -3') + diag('LOGCAT', 'logcat', '-d', '-t', '4000', '-v', 'brief', 'AndroidRuntime:E', 'ReactNativeJS:W', 'ExpoModulesCore:E', 'ActivityManager:E', 'DEBUG:F', 'libc:F', '*:S')
        try: err += '\n--- EMULATOR\n' + open('emulator.log', errors='replace').read()[-2500:] + subprocess.run('adb devices; ps aux | grep [q]emu | cut -c1-120; free -m; dmesg 2>/dev/null | tail -5', shell=True, capture_output=True, timeout=20).stdout.decode()
        except Exception as x: err += f'\n--- EMULATOR: {x}'
        try: shot('99-blad')
        except Exception: pass
    clean = lambda t: t.replace('%', '%25').replace('\r', '').replace('\n', '%0A')
    print('::notice title=Emulator Android::' + clean('\n'.join(notes) or 'brak wyników'))
    if err and crashed: print('::warning title=Emulator Android::System Android w emulatorze uruchomił się od nowa w trakcie testu' + clean('\n' + err[:1800])); sys.exit(75)
    if err and 'emulator-' not in subprocess.run(['adb', 'devices'], capture_output=True, timeout=20).stdout.decode(): print('::warning title=Emulator Android::Proces emulatora zakończył się sam (awaria emulatora, nie aplikacji)' + clean('\n' + err[-1500:])); sys.exit(75)
    if err: print('::error title=Emulator Android::' + clean(err)); sys.exit(1)
