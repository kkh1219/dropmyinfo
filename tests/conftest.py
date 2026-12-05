import os
import pytest


@pytest.fixture
def client(tmp_path):
    from dropmyinfo.bootstrap.api import create_app
    from dropmyinfo.bootstrap.config import Config
    from fastapi.testclient import TestClient
    cfg=Config(database_url=os.environ.get('TEST_DATABASE_URL','postgresql+psycopg://postgres:isolated-test-password@127.0.0.1:55432/dropmyinfo_test'), data_dir=tmp_path, secrets_dir=tmp_path/'secrets', app_origin='http://testserver', dev=True, bootstrap_secret='test-bootstrap', local_secret='test-local', internal_secret='test-worker')
    app=create_app(cfg, testing=True)
    with TestClient(app, base_url='http://testserver') as c:
        c.app_container=app.state.container
        yield c
    app.state.container.repo.close()


@pytest.fixture
def owner(client):
    r=client.post('/api/v1/owner/setup',json={'password':'test-owner-password','confirmation':'test-owner-password','bootstrap':'test-bootstrap'},headers={'Origin':'http://testserver'})
    assert r.status_code==201,r.text
    client.headers.update({'Origin':'http://testserver','X-CSRF-Token':r.json()['csrf_token']})
    return client
