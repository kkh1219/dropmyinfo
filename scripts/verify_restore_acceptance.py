"""Restore a local backup into NEW disposable databases, never the production DB.

No application lifespan/maintenance thread, OAuth credentials or external worker
is started for the restored real library. Reports contain counts/checks only.
"""
import argparse
import hashlib
import io
import json
from pathlib import Path
import re
import tempfile
import time
from uuid import uuid4

import psycopg
from psycopg import sql
from fastapi.testclient import TestClient
from dropmyinfo.bootstrap.api import create_app
from dropmyinfo.bootstrap.config import Config
from dropmyinfo.application.calendar import CalendarService

ADMIN = 'postgresql://postgres:isolated-test-password@127.0.0.1:55432/dropmyinfo_test'
PASSWORD = 'isolated-restore-password'


def canonical(rows):
    return json.dumps(sorted(rows, key=lambda r: json.dumps(r, sort_keys=True)), sort_keys=True, ensure_ascii=False, default=str)


def compare(container, expected):
    actual = container.repo.snapshot()
    for table, rows in expected.items():
        normalized = [{**r, 'state': 'PENDING', 'lease_token': None, 'lease_until': None}
                      if table == 'jobs' and r['state'] == 'RUNNING' else r for r in rows]
        assert canonical(actual[table]) == canonical(normalized), 'Snapshot mismatch: ' + table
    return {table: len(rows) for table, rows in expected.items()}


def authenticate(client, configured=False):
    data = {'password': PASSWORD, 'confirmation': PASSWORD, 'bootstrap': 'restore-review-bootstrap'}
    r = client.post('/api/v1/session/login' if configured else '/api/v1/owner/setup', json=data, headers={'Origin': 'http://testserver'})
    assert r.status_code in (200, 201), 'Disposable authentication failed'
    client.headers.update({'Origin': 'http://testserver', 'X-CSRF-Token': r.json()['csrf_token']})


def activate(client, container, raw):
    r = client.post('/api/v1/restores/validate', files={'file': ('checked.zip', raw, 'application/zip')})
    assert r.status_code == 201, 'Backup validation failed'
    record = r.json()
    body = {'nonce': record['nonce'], 'password': PASSWORD}
    before = canonical(container.repo.list('documents'))
    wrong = client.post('/api/v1/restores/' + record['id'] + '/activate', json={**body, 'password': 'wrong-test-password'})
    assert wrong.status_code == 401 and canonical(container.repo.list('documents')) == before
    wrong = client.post('/api/v1/restores/' + record['id'] + '/activate', json={**body, 'nonce': 'invalid-test-nonce'})
    assert wrong.status_code == 409 and canonical(container.repo.list('documents')) == before
    start = time.monotonic()
    r = client.post('/api/v1/restores/' + record['id'] + '/activate', json=body)
    assert r.status_code == 200 and r.json()['state'] == 'ACTIVE', 'Disposable activation failed'
    assert client.get('/api/v1/documents').status_code == 401 and not container.repo.list('sessions')
    assert client.post('/api/v1/restores/' + record['id'] + '/activate', json=body).status_code == 401
    authenticate(client, True)
    assert client.post('/api/v1/restores/' + record['id'] + '/activate', json=body).status_code == 409
    return r.json(), round(time.monotonic() - start, 3)


def verify_files(container, raw):
    import zipfile
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        manifest = json.loads(z.read('manifest.json'))
        assert set(json.loads(z.read('snapshot.json'))['tables']).isdisjoint({'owners', 'sessions'})
        for name, info in manifest['files'].items():
            assert hashlib.sha256(z.read(name)).hexdigest() == info['sha256'], 'Archive checksum failed'
            if name != 'snapshot.json':
                path = container.library.blobs.path(name.split('/')[1]) if name.startswith('originals/') else container.cfg.data_dir / name
                assert path.is_file() and hashlib.sha256(path.read_bytes()).hexdigest() == info['sha256'], 'Restored file checksum failed'
    return len(manifest['files']) - 1


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--backup', required=True, type=Path)
    parser.add_argument('--report', default=Path('test-results/resilience-acceptance/restore.json'), type=Path)
    args = parser.parse_args()
    raw = args.backup.read_bytes()
    databases, containers, report = [], [], {'actual_ai_requests': 0, 'production_restore': False, 'cases': []}
    try:
        with tempfile.TemporaryDirectory(prefix='dmi-restore-acceptance-') as directory:
            for kind in ['real-backup', 'synthetic-notes-calendar']:
                name = 'restore_review_' + uuid4().hex
                with psycopg.connect(ADMIN, autocommit=True) as db:
                    assert db.execute('select current_database()').fetchone()[0] == 'dropmyinfo_test'
                    db.execute(sql.SQL('CREATE DATABASE {}').format(sql.Identifier(name)))
                databases.append(name)
                data = Path(directory) / kind
                cfg = Config(database_url=ADMIN.replace('postgresql://', 'postgresql+psycopg://').replace('/dropmyinfo_test', '/' + name),
                             data_dir=data, secrets_dir=data / 'secrets', app_origin='http://testserver', dev=True,
                             bootstrap_secret='restore-review-bootstrap', local_secret='restore-review-local',
                             internal_secret='restore-review-worker', embeddings_enabled=False)
                app = create_app(cfg)
                c = app.state.container
                containers.append(c)
                # Deliberately no "with TestClient": restored queued jobs must not run.
                client = TestClient(app)
                authenticate(client)
                if kind == 'real-backup':
                    _, expected = c.backups.validate(args.backup)
                    archive = raw
                else:
                    first = c.library.capture('text', '합성 복원 보안 자료\nSSL은 암호화 연결이다. 회의 일정 2026-12-18', idempotency_key='restore-seed-1', ai_allowed=False)
                    second = c.library.capture('text', '휴지통 원본 합성 자료', idempotency_key='restore-seed-2', ai_allowed=False)
                    while c.worker.run_once():
                        pass
                    doc = c.library.document(first['id'])
                    topic = c.library.create_topic('직접 지정한 복원 주제')
                    c.library.assign_topics(doc['id'], {'expected_version': doc['version'], 'topic_ids': [topic['id']]})
                    note = c.library.save_annotation({'title': '복원 메모', 'content': '보존할 첫 메모', 'document_id': doc['id'],
                                                     'source_refs': [{'document_id': doc['id'], 'revision_id': doc['revision_id']}], 'idempotency_key': 'restore-note'})
                    note = c.library.save_annotation({'content': '보존할 두 번째 메모\n줄바꿈', 'expected_version': note['version']}, note['id'])
                    calendar = CalendarService(c.repo)
                    month = calendar.month('2026-12')
                    candidate = month['items'][0]
                    calendar.save({'document_id': doc['id'], 'candidate_id': candidate['id'], 'state': 'saved', 'title': '직접 확정한 회의', 'date': '2026-12-19', 'expected_version': month['version']})
                    c.library.trash(second['id'], c.library.document(second['id'])['version'])
                    backup = c.backups.create()
                    c.backups.build(backup['id'])
                    archive = (c.backups.root / (backup['id'] + '.zip')).read_bytes()
                    _, expected = c.backups.validate(c.backups.root / (backup['id'] + '.zip'))
                    c.library.capture('text', '복원 직전 상태도 롤백 백업으로 보존', idempotency_key='restore-later', ai_allowed=False)
                    c.library.save_annotation({'content': '복원 직전 세 번째 메모', 'expected_version': note['version']}, note['id'])
                previous = c.repo.snapshot()
                result, elapsed = activate(client, c, archive)
                counts = compare(c, expected)
                file_count = verify_files(c, archive)
                _, rollback = c.backups.validate(c.backups.root / (result['rollback_backup_id'] + '.zip'))
                for table in ['documents', 'annotations', 'annotation_versions', 'topics']:
                    assert canonical(rollback[table]) == canonical(previous[table]), 'Rollback backup mismatch'
                # Exercise restored source text search without embeddings or generation.
                checked = 0
                for d in expected['documents']:
                    if d['deleted_at'] or not d['search_text']:
                        continue
                    terms = list(dict.fromkeys(re.findall(r'[가-힣A-Za-z]{4,}', d['search_text'])))[:20]
                    if any(d['id'] in {x['id'] for x in c.library.search(t, limit=100)['items']} for t in terms):
                        checked += 1
                    if checked >= 3:
                        break
                assert checked >= (1 if kind.startswith('synthetic') else 3), 'Restored search did not find sources'
                # Malformed archives cannot alter the successfully restored library.
                before = canonical(c.repo.list('documents'))
                invalid = client.post('/api/v1/restores/validate', files={'file': ('broken.zip', b'not-a-zip', 'application/zip')})
                assert invalid.status_code == 422 and canonical(c.repo.list('documents')) == before
                assert c.ai.request_count == 0 and c.ai.status()['state'] == 'WAITING_AUTH'
                assert {p.name for p in c.cfg.secrets_dir.glob('*.enc')} == {'host.enc'}, 'Unexpected account credentials in restored environment'
                report['cases'].append({'kind': kind, 'tables': counts, 'files_verified': file_count,
                                        'sample_searches': checked, 'restore_seconds': elapsed,
                                        'invalid_password_nonce_archive_rejected': True,
                                        'sessions_revoked_and_single_use': True, 'rollback_backup_verified': True,
                                        'all_snapshot_tables_equal': True, 'oauth_credentials_absent': True})
                client.close()
    finally:
        for c in containers:
            c.repo.close()
        with psycopg.connect(ADMIN, autocommit=True) as db:
            for name in databases:
                assert re.fullmatch(r'restore_review_[a-f0-9]{32}', name)
                db.execute(sql.SQL('DROP DATABASE {} WITH (FORCE)').format(sql.Identifier(name)))
            report['disposable_databases_removed'] = not any(db.execute('select 1 from pg_database where datname=%s', (name,)).fetchone() for name in databases)
    args.report.parent.mkdir(parents=True, exist_ok=True)
    args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print('Real backup + nonempty notes/calendar restore checks passed; no production restore or AI calls')


if __name__ == '__main__':
    main()
