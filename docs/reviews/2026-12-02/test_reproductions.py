"""Review-only failing specifications. Explicit invocation; never uses the owner DB.

These assertions describe expected behavior and intentionally expose current defects.
They are kept outside the normal tests/ suite until fixes are authorized.
"""
from datetime import datetime, timedelta, timezone
import os

import pytest
from fastapi.testclient import TestClient
from dropmyinfo.bootstrap.api import create_app
from dropmyinfo.bootstrap.config import Config


@pytest.fixture
def owner(tmp_path):
    database_url = os.environ.get('TEST_DATABASE_URL', 'postgresql+psycopg://postgres:isolated-test-password@127.0.0.1:55432/dropmyinfo_test')
    cfg = Config(database_url=database_url, data_dir=tmp_path, secrets_dir=tmp_path/'credentials', app_origin='http://testserver', dev=True, bootstrap_secret='review-bootstrap', local_secret='review-local', internal_secret='review-worker', embeddings_enabled=False)
    app = create_app(cfg, testing=True)
    with TestClient(app) as client:
        client.container = app.state.container
        result = client.post('/api/v1/owner/setup', json={'password':'review-only-password','confirmation':'review-only-password','bootstrap':'review-bootstrap'}, headers={'Origin':'http://testserver'})
        assert result.status_code == 201
        client.headers.update({'Origin':'http://testserver','X-CSRF-Token':result.json()['csrf_token']})
        yield client
    app.state.container.repo.close()


def test_expired_backup_lease_recovers_after_api_restart(owner):
    c = owner.container
    backup = c.backups.create()
    job = c.repo.claim(['BACKUP'], 'interrupted-process')
    assert job['id'] == backup['id']
    c.repo.kv_set('maintenance', True)
    c.repo.update('jobs', job['id'], {'lease_until':datetime.now(timezone.utc)-timedelta(minutes=2)})
    # Reconstruct the application without resetting the existing database.
    restarted = create_app(c.cfg, testing=False).state.container
    try:
        progressed = restarted.maintenance.run_once()
        assert progressed and restarted.repo.kv_get('maintenance') is False, 'Persisted maintenance flag prevents expired backup lease from being reclaimed after restart'
    finally:
        restarted.repo.close()


def test_scheduled_backup_enforces_retention_after_success(owner):
    c = owner.container
    settings = c.library.settings()
    c.library.update_settings({'expected_version':settings['version'],'backup_hour':0,'backup_retention':1})
    old = c.backups.create()
    c.maintenance.run_once()
    assert c.repo.kv_get('backup:'+old['id'])['state'] == 'READY'
    c.maintenance.schedule()
    assert c.maintenance.run_once()
    ready = [r['value'] for r in c.repo.list('settings_and_operations') if r['id'].startswith('backup:') and r['value'].get('state') == 'READY']
    assert len(ready) == 1, f'Retention=1 but {len(ready)} completed ZIP backups remain'


def test_keyword_search_paginates_all_matching_documents(owner):
    c = owner.container
    for index in range(105):
        c.library.capture('text', f'검토키워드 문서 {index}', idempotency_key=f'review-search-{index}', ai_allowed=False)
    assert c.library.documents(limit=100)['total'] == 105
    found = []
    cursor = 0
    while True:
        result = c.library.search('검토키워드', cursor=cursor, limit=40)
        found.extend(row['id'] for row in result['items'])
        if result['next_cursor'] is None:
            break
        cursor = result['next_cursor']
    assert len(set(found)) == 105, f'{len(set(found))}/105 matching documents reachable through search pagination'
