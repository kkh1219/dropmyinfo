"""Owns one disposable DB and restarts its real API process during browser tests."""
import json
import multiprocessing
import os
from pathlib import Path
import re
import subprocess
import tempfile
import threading
import time
from uuid import uuid4

import httpx
import psycopg
from psycopg import sql
from dropmyinfo.bootstrap.api import create_app
from dropmyinfo.bootstrap.config import Config

ADMIN = 'postgresql://postgres:isolated-test-password@127.0.0.1:55432/dropmyinfo_test'


def serve(cfg):
    import uvicorn
    app = create_app(cfg)
    c = app.state.container
    stop = threading.Event()

    def work():
        while not stop.is_set():
            if not c.worker.run_once():
                stop.wait(.1)

    thread = threading.Thread(target=work, daemon=True)
    thread.start()
    try:
        uvicorn.run(app, host='127.0.0.1', port=18770, log_level='warning', access_log=False, timeout_graceful_shutdown=2)
    finally:
        stop.set()
        thread.join(timeout=3)
        assert c.ai.request_count == 0
        c.repo.close()


def main():
    name = 'restart_review_' + uuid4().hex
    report = Path('test-results/resilience-acceptance')
    report.mkdir(parents=True, exist_ok=True)
    with psycopg.connect(ADMIN, autocommit=True) as db:
        assert db.execute('select current_database()').fetchone()[0] == 'dropmyinfo_test'
        db.execute(sql.SQL('CREATE DATABASE {}').format(sql.Identifier(name)))
    process = browser = None
    result = {'actual_ai_requests': 0, 'production_data_accessed': False}
    try:
        with tempfile.TemporaryDirectory(prefix='dmi-restart-review-') as folder:
            cfg = Config(database_url=ADMIN.replace('postgresql://', 'postgresql+psycopg://').replace('/dropmyinfo_test', '/' + name),
                         data_dir=Path(folder), secrets_dir=Path(folder) / 'secrets', app_origin='http://127.0.0.1:18770', dev=True,
                         bootstrap_secret='isolated-flow-bootstrap', local_secret='restart-local', internal_secret='restart-worker',
                         embeddings_enabled=False, home_mascot_enabled=True)
            ctx = multiprocessing.get_context('spawn')

            def start():
                p = ctx.Process(target=serve, args=(cfg,))
                p.start()
                with httpx.Client(trust_env=False, timeout=.3) as client:
                    for _ in range(150):
                        try:
                            if client.get(cfg.app_origin + '/healthz').status_code == 200:
                                return p
                        except httpx.TransportError:
                            pass
                        assert p.is_alive(), 'Disposable API exited early'
                        time.sleep(.1)
                p.terminate()
                p.join(timeout=5)
                raise AssertionError('Disposable API readiness timed out')

            process = start()
            first_pid = process.pid
            control = Path(folder) / 'control'
            control.mkdir()
            browser = subprocess.Popen(['node', 'scripts/verify_restart_browser.mjs'], env={**os.environ, 'DMI_RESTART_CONTROL': str(control)})
            deadline = time.monotonic() + 100
            while not (control / 'restart.request').exists():
                assert browser.poll() is None and time.monotonic() < deadline, 'Browser did not request restart'
                time.sleep(.1)
            # Deliberate abrupt loss: PostgreSQL/files must survive process death.
            process.kill()
            process.join(timeout=5)
            assert process.exitcode == -9, 'Disposable crash injection failed'
            result['abrupt_process_loss'] = True
            (control / 'stopped').write_text('stopped')
            # Leave the service absent until the browser observes a real failure.
            deadline = time.monotonic() + 30
            while not (control / 'failure-observed').exists():
                assert browser.poll() is None and time.monotonic() < deadline, 'Browser did not observe outage'
                time.sleep(.1)
            process = start()
            result['different_api_process'] = process.pid != first_pid
            (control / 'restarted').write_text('restarted')
            assert browser.wait(timeout=70) == 0, 'Browser restart assertions failed'
            process.terminate()
            process.join(timeout=6)
            assert not process.is_alive() and process.exitcode in (0, -15)
            c = create_app(cfg).state.container
            docs = c.repo.list('documents')
            assert len(docs) == 1 and all(not d['ai_allowed'] for d in docs)
            assert c.ai.status()['daily_requests_used'] == 0
            result.update(document_count=len(docs), ai_state=c.ai.status()['state'], all_sources_ai_excluded=True)
            c.repo.close()
    finally:
        if browser and browser.poll() is None:
            browser.terminate()
            try:
                browser.wait(timeout=5)
            except subprocess.TimeoutExpired:
                browser.kill()
                browser.wait(timeout=5)
        if process and process.is_alive():
            process.terminate()
            process.join(timeout=6)
            if process.is_alive():
                process.kill()
                process.join(timeout=5)
        with psycopg.connect(ADMIN, autocommit=True) as db:
            assert re.fullmatch(r'restart_review_[a-f0-9]{32}', name)
            db.execute(sql.SQL('DROP DATABASE {} WITH (FORCE)').format(sql.Identifier(name)))
            result['disposable_database_removed'] = not db.execute('select 1 from pg_database where datname=%s', (name,)).fetchone()
    (report / 'restart-server.json').write_text(json.dumps(result, indent=2) + '\n')
    print('Actual API process restart and cleanup passed')


if __name__ == '__main__':
    main()
