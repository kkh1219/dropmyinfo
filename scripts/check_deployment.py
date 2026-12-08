"""Read-only running-image parity and TLS/access-boundary verification."""
from pathlib import Path
import hashlib,json,os,ssl,subprocess,sys
import httpx
root=Path(__file__).resolve().parents[1]
docker='/Applications/Docker.app/Contents/Resources/bin/docker' if Path('/Applications/Docker.app').exists() else 'docker'
script="from pathlib import Path;import dropmyinfo,hashlib; p=Path(dropmyinfo.__file__).parent; h=hashlib.sha256(); [(h.update(str(f.relative_to(p)).encode()),h.update(f.read_bytes())) for f in sorted(p.rglob('*.py'))]; print(h.hexdigest())"
remote=subprocess.check_output([docker,'compose','exec','-T','api','python','-c',script],cwd=root,text=True,timeout=20).strip()
package=root/'backend/dropmyinfo';h=hashlib.sha256()
for f in sorted(package.rglob('*.py')):h.update(str(f.relative_to(package)).encode());h.update(f.read_bytes())
assert remote==h.hexdigest(),'Running API differs from the source tree'
settings=dict(line.split('=',1) for line in (root/'.env').read_text().splitlines() if '=' in line and not line.startswith('#'))
tailscale='compose.tailscale.yaml' in settings.get('COMPOSE_FILE','').split(':')
origin=settings['TAILSCALE_ORIGIN'] if tailscale else settings['APP_ORIGIN']
ctx=ssl.create_default_context() if tailscale else ssl.create_default_context(cafile=str(root/'.runtime/dropmyinfo-root.crt'))
with httpx.Client(verify=ctx,trust_env=False,timeout=6) as client:
    status={}
    for path,expected in [('/',200),('/api/v1/app-state',200),('/api/v1/documents',401),('/local/ai/start',403),('/auth/callback',403)]:
        r=client.get(origin+path);assert r.status_code==expected,(path,r.status_code);status[path]=r.status_code
        if path=='/':assert (root/'frontend/dist/index.html').read_text()==r.text,'Running web differs from the built frontend'
        if path=='/api/v1/app-state':
            state=r.json();assert state['authenticated'] is False and 'document_count' not in state,'Private data must not be exposed'
            owner_unconfigured=not state['owner_configured']
            if '--expect-unconfigured' in sys.argv:assert owner_unconfigured,'Owner is already configured'
    assert client.get('http://127.0.0.1:8080/api/v1/app-state').status_code==404
    assert client.get('http://127.0.0.1:8080/local/ai/start?intent=invalid-test-intent').status_code==409
result={'origin':origin,'tls_certificate_verified':True,'source_parity':True,'frontend_parity':True,'owner_unconfigured':owner_unconfigured,'routes':status,'loopback_api_not_exposed':True}
(root/'test-results/deployment-check.json').write_text(json.dumps(result,ensure_ascii=False,indent=2))
print(json.dumps(result,ensure_ascii=False))
