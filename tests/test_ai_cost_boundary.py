"""Deterministic clock/real thread ordering; every upstream request is mocked."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
import json
import threading

from cryptography.fernet import Fernet
import httpx
import pytest

from dropmyinfo.adapters import auth
from dropmyinfo.domain.rules import AppError


class Repo:
    def __init__(self): self.values = {}
    def kv_get(self, key, default=None): return self.values.get(key, default)
    def kv_set(self, key, value): self.values[key] = value
    @contextmanager
    def transaction(self): yield self
    def advisory(self, key): pass


@pytest.fixture
def gateway(tmp_path, monkeypatch):
    clock = [datetime(2026, 12, 7, tzinfo=timezone.utc)]
    monkeypatch.setattr(auth, 'utcnow', lambda: clock[0])
    ai = auth.ChatGPTGateway(auth.Vault(tmp_path, Fernet.generate_key().decode()), Repo())
    ai.vault.write('account', {'subject': 'synthetic', 'client_id': 'synthetic-client', 'access_token': 'not-real', 'refresh_token': 'not-real', 'scopes': ['chatgpt.tokens.use.direct'], 'model': 'synthetic-model', 'expires_at': clock[0].isoformat()})
    ai.vault.write('cost-policy', {'client_id': 'synthetic-client', 'credits_disabled': True, 'auto_purchase_disabled': True, 'verified_until': (clock[0] + timedelta(minutes=1)).isoformat()})
    return ai, clock


def completed():
    return httpx.Response(200, text='data: '+json.dumps({'type':'response.output_text.delta','delta':'synthetic'})+'\n\ndata: '+json.dumps({'type':'response.completed'})+'\n\n')


@pytest.mark.parametrize('change,code', [('expiry', 'COST_POLICY_UNVERIFIED'), ('revoke', 'COST_POLICY_UNVERIFIED'), ('scope', 'WAITING_AUTH')])
def test_refresh_cannot_cross_final_cost_or_permission_boundary(gateway, change, code):
    ai, clock = gateway; calls = []
    def upstream(req):
        calls.append(req.url.path)
        if req.url.path.endswith('/oauth/token'):
            if change == 'expiry': clock[0] += timedelta(minutes=2)
            if change == 'revoke': ai.vault.remove('cost-policy')
            tokens = {'access_token':'not-real-refreshed', 'expires_in':3600}
            if change == 'scope': tokens['scope'] = 'openid profile'
            return httpx.Response(200, json=tokens)
        return completed()
    ai.http = httpx.Client(transport=httpx.MockTransport(upstream))
    with pytest.raises(AppError) as error: ai.generate('', [], 'synthetic')
    assert error.value.code == code
    assert calls == ['/api/accounts/oauth/token']
    assert ai.request_count == 0
    assert ai.status()['daily_requests_used'] == 0


def test_waiting_for_generation_lock_must_recheck_cost_before_refresh(gateway, monkeypatch):
    ai, _ = gateway; entered = threading.Event(); calls = []
    original = ai.status
    def status():
        result = original(); entered.set(); return result
    monkeypatch.setattr(ai, 'status', status)
    def upstream(req):
        calls.append(req.url.path)
        if req.url.path.endswith('/oauth/token'):
            return httpx.Response(200, json={'access_token':'not-real-refreshed','expires_in':3600})
        return completed()
    ai.http = httpx.Client(transport=httpx.MockTransport(upstream))
    with ThreadPoolExecutor(max_workers=1) as pool:
        ai.generation_lock.acquire()
        try:
            future = pool.submit(ai.generate, '', [], 'synthetic')
            assert entered.wait(3)
            ai.vault.remove('cost-policy')
        finally: ai.generation_lock.release()
        with pytest.raises(AppError) as error: future.result(timeout=3)
    assert error.value.code == 'COST_POLICY_UNVERIFIED'
    assert calls == [] and ai.request_count == 0 and ai.status()['daily_requests_used'] == 0


def test_valid_refresh_sends_one_request_with_current_token_and_model(gateway):
    ai, _ = gateway; calls = []
    def upstream(req):
        calls.append(req.url.path)
        if req.url.path.endswith('/oauth/token'):
            return httpx.Response(200, json={'access_token':'not-real-refreshed','expires_in':3600})
        assert req.headers['Authorization'] == 'Bearer not-real-refreshed'
        body = json.loads(req.content)
        assert body['model'] == 'synthetic-model' and body['tools'] == []
        assert body['store'] is False and body['stream'] is True
        return completed()
    ai.http = httpx.Client(transport=httpx.MockTransport(upstream))
    assert ai.generate('', [], 'synthetic') == 'synthetic'
    assert calls == ['/api/accounts/oauth/token', '/v1/responses']
    assert ai.request_count == 1 and ai.status()['daily_requests_used'] == 1


def test_failed_token_refresh_is_not_counted_as_inference(gateway):
    ai, _ = gateway
    ai.http = httpx.Client(transport=httpx.MockTransport(lambda req: httpx.Response(401)))
    with pytest.raises(AppError) as error: ai.generate('', [], 'synthetic')
    assert error.value.code == 'WAITING_AUTH'
    assert ai.request_count == 0 and ai.status()['daily_requests_used'] == 0
