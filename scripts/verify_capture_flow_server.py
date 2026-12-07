"""Loopback-only disposable real API/worker for browser capture-to-reader checks.

Uses the explicit compose.test.yaml database server; never reads production env.
Stop with Ctrl-C to write a content-free report and drop only this run's database.
"""
import argparse
import json
from pathlib import Path
import tempfile
import threading
from uuid import uuid4

import psycopg
from psycopg import sql
import uvicorn

from dropmyinfo.bootstrap.api import create_app
from dropmyinfo.bootstrap.config import Config


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=18769)
    parser.add_argument('--origin', help='Optional loopback proxy origin for isolated HTTP checks')
    parser.add_argument('--report', type=Path, default=Path('test-results/capture-flow/server.json'))
    args = parser.parse_args()
    # No production environment variables, mounted secrets, or reset flags.
    admin = 'postgresql://postgres:isolated-test-password@127.0.0.1:55432/dropmyinfo_test'
    name = 'flow_review_' + uuid4().hex
    with psycopg.connect(admin, autocommit=True) as db:
        assert db.execute('select current_database()').fetchone()[0] == 'dropmyinfo_test'
        db.execute(sql.SQL('CREATE DATABASE {}').format(sql.Identifier(name)))
    try:
        with tempfile.TemporaryDirectory(prefix='dmi-capture-flow-') as folder:
            cfg = Config(
                database_url='postgresql+psycopg://postgres:isolated-test-password@127.0.0.1:55432/' + name,
                data_dir=Path(folder), secrets_dir=Path(folder) / 'secrets',
                app_origin=args.origin or f'http://127.0.0.1:{args.port}', dev=True,
                bootstrap_secret='isolated-flow-bootstrap', local_secret='isolated-flow-local',
                internal_secret='isolated-flow-worker', embeddings_enabled=False,
                home_mascot_enabled=True,
            )
            app = create_app(cfg)  # Normal initializer and isolated production parser.
            c = app.state.container
            stop = threading.Event()
            worker_errors = []

            def work():
                while not stop.is_set():
                    try:
                        if not c.worker.run_once():
                            stop.wait(0.1)
                    except Exception as error:
                        worker_errors.append(type(error).__name__)
                        stop.wait(0.2)

            thread = threading.Thread(target=work, daemon=True)
            thread.start()
            print(f'Isolated real API/worker: {cfg.app_origin}; disposable database {name}', flush=True)
            try:
                uvicorn.run(app, host='127.0.0.1', port=args.port, access_log=False, log_level='warning')
            finally:
                stop.set()
                thread.join(timeout=10)
                status = c.ai.status()
                docs = c.repo.list('documents')
                report = {
                    'isolated_database': name, 'production_data_accessed': False,
                    'real_api_and_worker': True, 'embedding': 'disabled-lexical-search',
                    'document_count': len(docs),
                    'document_types': [d['file_type'] for d in docs],
                    'all_documents_external_ai_disabled': all(not d['ai_allowed'] for d in docs),
                    'ai_request_count': c.ai.request_count,
                    'ai_state': status['state'], 'cost_policy': status['cost_policy'],
                    'worker_errors': worker_errors,
                }
                args.report.parent.mkdir(parents=True, exist_ok=True)
                args.report.write_text(json.dumps(report, indent=2) + '\n')
                c.repo.close()
    finally:
        with psycopg.connect(admin, autocommit=True) as db:
            assert name.startswith('flow_review_') and len(name) == 44
            db.execute(sql.SQL('DROP DATABASE {} WITH (FORCE)').format(sql.Identifier(name)))


if __name__ == '__main__':
    main()
