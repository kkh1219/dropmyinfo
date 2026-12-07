"""Private connection preparation must not expose the local administration gateway."""
import importlib.util
import json
from pathlib import Path
import subprocess

import pytest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('tailscale_access', ROOT / 'scripts/tailscale_access.py')
access = importlib.util.module_from_spec(spec)
spec.loader.exec_module(access)


def test_connected_device_uses_exact_https_dns_name():
    assert access.origin_from_status({
        'BackendState': 'Running',
        'Self': {'Online': True, 'DNSName': 'dropmyinfo.tail1234.ts.net.'},
    }) == 'https://dropmyinfo.tail1234.ts.net'


@pytest.mark.parametrize('status', [
    {}, {'BackendState': 'NeedsLogin'},
    {'BackendState': 'Running', 'Self': {'Online': False, 'DNSName': 'dropmyinfo.tail1234.ts.net'}},
    *[{'BackendState': 'Running', 'Self': {'Online': True, 'DNSName': name}} for name in (
        '', 'localhost', 'example.com', 'https://dropmyinfo.tail1234.ts.net',
        'dropmyinfo.tail1234.ts.net/evil', 'dropmyinfo.tail1234.ts.net:443',
        'dropmyinfo..ts.net', '-dropmyinfo.tail1234.ts.net', 'dropmyinfo.ts.net',
        'dropmyinfo.tail1234.ts.net\nOTHER=value',
    )],
])
def test_unready_device_or_invalid_hostname_is_rejected(status):
    with pytest.raises(ValueError):
        access.origin_from_status(status)


def test_startup_rejects_a_different_logged_in_device(tmp_path, monkeypatch, capsys):
    env=tmp_path/'.env'
    env.write_text('DMI_ACCESS_MODE=tailscale\nCOMPOSE_FILE=compose.yaml:compose.tailscale.yaml\n'
                   'APP_ORIGIN=https://expected.tail1234.ts.net\nTAILSCALE_ORIGIN=https://expected.tail1234.ts.net\n')
    monkeypatch.setattr(access.shutil,'which',lambda _: '/verified/tailscale')
    monkeypatch.setattr(access.subprocess,'run',lambda *a,**kw: subprocess.CompletedProcess(
        a[0],0,stdout=json.dumps({'BackendState':'Running','Self':{'Online':True,'DNSName':'other.tail1234.ts.net.'}})))
    assert access.main(['--check-config'],env_path=env)==1
    assert '다릅니다' in capsys.readouterr().err


def test_lan_startup_does_not_require_tailscale(tmp_path, monkeypatch):
    env=tmp_path/'.env';env.write_text('APP_ORIGIN=https://127.0.0.1:8443\n')
    def unexpected(*args,**kwargs):
        raise AssertionError('LAN startup must not call Tailscale')
    monkeypatch.setattr(access.shutil,'which',unexpected)
    assert access.main(['--check-config'],env_path=env)==0


def test_secure_cookie_and_csrf_on_exact_tailscale_origin(owner):
    from fastapi.testclient import TestClient
    cfg=owner.app_container.cfg
    cfg.dev=False;cfg.app_origin='https://dropmyinfo.tail1234.ts.net'
    with TestClient(owner.app,base_url=cfg.app_origin) as https:
        login=https.post('/api/v1/session/login',json={'password':'test-owner-password'},headers={'Origin':cfg.app_origin})
        assert login.status_code==200
        cookie=login.headers['set-cookie'].lower()
        assert all(flag in cookie for flag in ('secure','httponly','samesite=strict'))
        csrf=login.json()['csrf_token']
        data={'kind':'text','content':'연결 시험 원문','title':'비공개 연결 시험','idempotency_key':'ts-origin-check','ai_allowed':False}
        for origin in ('https://evil.example','https://192.168.1.12:8443'):
            assert https.post('/api/v1/captures',json=data,headers={'Origin':origin,'X-CSRF-Token':csrf}).status_code==403
        assert https.post('/api/v1/captures',json=data,headers={'Origin':cfg.app_origin}).status_code==403
        saved=https.post('/api/v1/captures',json=data,headers={'Origin':cfg.app_origin,'X-CSRF-Token':csrf})
        assert saved.status_code==201
        assert https.get('/api/v1/documents/'+saved.json()['id']).status_code==200
        assert owner.app_container.ai.request_count==0


def test_compose_overlay_removes_lan_binding_and_preserves_data(tmp_path):
    docker = Path('/Applications/Docker.app/Contents/Resources/bin/docker')
    if not docker.exists():
        pytest.skip('Docker CLI unavailable')
    env = tmp_path / 'trial.env'
    env.write_text('LAN_BIND_IP=192.168.1.12\nAPP_HOST=192.168.1.12\n'
                   'APP_ORIGIN=https://192.168.1.12:8443\n'
                   'TAILSCALE_ORIGIN=https://dropmyinfo.tail1234.ts.net\n')
    command = [str(docker), 'compose', '--env-file', str(env), '-f', str(ROOT / 'compose.yaml')]
    base = json.loads(subprocess.check_output(command + ['config', '--format', 'json']))
    merged = json.loads(subprocess.check_output(command + ['-f', str(ROOT / 'compose.tailscale.yaml'),
                                                          'config', '--format', 'json']))
    assert merged['services']['api']['environment']['DMI_APP_ORIGIN'] == 'https://dropmyinfo.tail1234.ts.net'
    ports = merged['services']['web']['ports']
    assert {(p['host_ip'], str(p['published']), p['target']) for p in ports} == {
        ('127.0.0.1', '8090', 8090), ('127.0.0.1', '8080', 8080),
    }
    for service in ('api', 'worker', 'db'):
        assert merged['services'][service].get('volumes') == base['services'][service].get('volumes')
    assert merged['volumes'] == base['volumes']
