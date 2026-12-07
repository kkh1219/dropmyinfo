"""Three explicit synthetic subscription requests; no production source documents.

Run inside the API container with the normal mounted OAuth credentials, after
the owner confirms provider plan limit <=40%, credits off and auto purchase off.
Uses only a fresh database on the separate compose.test.yaml PostgreSQL server.
"""
import argparse
import json
from pathlib import Path
import tempfile
from uuid import uuid4

import psycopg
from psycopg import sql

from dropmyinfo.bootstrap.api import create_app
from dropmyinfo.bootstrap.config import Config


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--confirm-plan-limit-40',action='store_true',required=True)
    parser.add_argument('--report',type=Path,required=True)
    args=parser.parse_args()
    live=create_app().state.container
    before=live.ai.status()
    if before['state']!='READY' or before['cost_policy']!='VERIFIED_PLAN_ONLY':
        raise RuntimeError('Verified subscription access is required; no test was sent')
    if before['active_requests'] or any(j['stage'] in {'SUMMARY','ANSWER','EDIT'} and j['state'] in {'PENDING','RUNNING'} for j in live.repo.list('jobs')):
        raise RuntimeError('Wait for existing AI tasks; no test was sent')
    name='quality_live_'+uuid4().hex
    admin='postgresql://postgres:isolated-test-password@host.docker.internal:55432/dropmyinfo_test'
    report={'source':'synthetic-only','production_documents_sent':False,'provider_limit_confirmed':True,'cases':[]}
    with psycopg.connect(admin,autocommit=True) as db:
        assert db.execute('select current_database()').fetchone()[0]=='dropmyinfo_test'
        db.execute(sql.SQL('CREATE DATABASE {}').format(sql.Identifier(name)))
    c=None
    try:
        with tempfile.TemporaryDirectory(prefix='retrieval-ai-') as folder:
            cfg=Config(database_url='postgresql+psycopg://postgres:isolated-test-password@host.docker.internal:55432/'+name,
                       data_dir=Path(folder),secrets_dir=Path(folder)/'credentials',dev=True,
                       app_origin='http://127.0.0.1:18769',bootstrap_secret='synthetic-only',
                       local_secret='synthetic-local',internal_secret='synthetic-worker',embeddings_enabled=False)
            c=create_app(cfg).state.container
            c.maintenance.ai=live.ai
            cases=[('김치찌개 레시피','김치찌개 레시피','레시피'),
                   ('콘치즈 레시피','콘치즈 레시피','레시피'),
                   ('보안 강의 자료','정보 보안의 기본 목표는 기밀성, 무결성, 가용성이다. '
                    '기밀성은 허가된 사람만 정보를 읽게 하는 성질이며, 무결성은 허가되지 않은 변경을 막는 성질이다. '
                    '가용성은 필요한 때 시스템과 정보를 이용할 수 있도록 유지하는 성질이다. '
                    '위협은 손실을 일으킬 수 있는 원인이고 취약점은 악용될 수 있는 약점이다. '
                    '심층 방어는 여러 보호 수단을 겹쳐 단일 수단의 실패에 대비한다.','정보보안')]
            for index,(title,text,expected) in enumerate(cases):
                d=c.library.capture('text',text,title,idempotency_key='quality-'+str(index),ai_allowed=True)
                original=c.library.blobs.path(d['sha256']).read_bytes()
                with c.repo.transaction() as tx:job=c.library.enqueue(tx,'SUMMARY',d)
                if not c.maintenance.run_once():raise RuntimeError('Synthetic analysis did not run')
                result=c.library.document(d['id'])
                topics=[c.repo.get('topics',id)['name'] for id in result['topic_ids']]
                report['cases'].append({'title':title,'state':result['ai_state'],'summary':result['summary'],
                                        'topics':topics,'expected_topic':expected,
                                        'original_unchanged':c.library.blobs.path(d['sha256']).read_bytes()==original})
                if result['ai_state']!='READY' or topics!=[expected]:
                    raise RuntimeError('Actual model classification requires review; no automatic retry')
                print(json.dumps({'case':index+1,'state':result['ai_state'],'topics':topics},ensure_ascii=False),flush=True)
    finally:
        report['actual_inference_requests']=live.ai.request_count
        after=live.ai.status()
        report['daily_requests_before']=before['daily_requests_used']
        report['daily_requests_after']=after['daily_requests_used']
        args.report.parent.mkdir(parents=True,exist_ok=True)
        args.report.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
        # /tmp can be a container tmpfs; also emit synthetic-only evidence so
        # a successful costly test never needs repeating just to recover it.
        print(json.dumps({'report':report},ensure_ascii=False),flush=True)
        if c:c.repo.close()
        with psycopg.connect(admin,autocommit=True) as db:
            assert name.startswith('quality_live_') and len(name)==45
            db.execute(sql.SQL('DROP DATABASE {} WITH (FORCE)').format(sql.Identifier(name)))
        live.repo.close()


if __name__=='__main__':main()
