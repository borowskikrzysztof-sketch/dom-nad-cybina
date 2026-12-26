"""Pobiera publiczny obraz z Docker Hub bez Dockera i wypakowuje wskazane pliki.
Użycie: pull_image.py <repo> <tag> <katalog> <ścieżka...>   (testy na prawdziwym GoTrue i PostgREST)"""
import io, json, os, subprocess, sys, tarfile
repo, tag, out, *want = sys.argv[1:]
def get(url, headers=None, raw=False):
    cmd = ['curl', '-sSfL', '--retry', '3', '-m', '240', url] + [x for k, v in (headers or {}).items() for x in ('-H', f'{k}: {v}')]
    r = subprocess.run(cmd, capture_output=True)
    if r.returncode: sys.exit(r.stderr.decode()[:500])
    return r.stdout if raw else json.loads(r.stdout)
auth = {'Authorization': 'Bearer ' + get(f'https://auth.docker.io/token?service=registry.docker.io&scope=repository:{repo}:pull')['token']}
accept = {**auth, 'Accept': ','.join(f'application/vnd.{t}+json' for t in ('oci.image.index.v1', 'docker.distribution.manifest.list.v2', 'docker.distribution.manifest.v2', 'oci.image.manifest.v1'))}
base = f'https://registry-1.docker.io/v2/{repo}'
man = get(f'{base}/manifests/{tag}', accept)
if 'manifests' in man:
    man = get(f"{base}/manifests/" + next(m['digest'] for m in man['manifests'] if m['platform']['architecture'] == 'amd64' and m['platform']['os'] == 'linux'), accept)
os.makedirs(out, exist_ok=True)
for layer in man['layers']:
    tar = tarfile.open(fileobj=io.BytesIO(get(f"{base}/blobs/{layer['digest']}", auth, True)), mode='r:*')
    tar.extractall(out, members=[m for m in tar.getmembers() if any(m.name.lstrip('./').startswith(w) for w in want)], filter='tar')
