"""Disposable PostgreSQL/API benchmark; synthetic data only, no AI/network worker.

Small ~1 KiB notes share 100 originals. This does not simulate 50k large PDFs.
No production env, credentials, DB reset or background lifespan is used.
"""
import argparse
import hashlib
from io import BytesIO
import json
from pathlib import Path
import statistics
import resource
import sys
import tempfile
import time
from uuid import uuid4
import psycopg
from psycopg import sql
from sqlalchemy import event,insert,text
from fastapi.testclient import TestClient
from dropmyinfo.bootstrap.api import create_app
from dropmyinfo.bootstrap.config import Config
from dropmyinfo.adapters.postgres import BLOBS,DOCS,REVISIONS,KV
from dropmyinfo.domain.dates import EXTRACTOR_VERSION

ADMIN='postgresql://postgres:isolated-test-password@127.0.0.1:55432/dropmyinfo_test'


def main():
    p=argparse.ArgumentParser();p.add_argument('--sizes',type=int,nargs='+',default=[1000,10000,50000]);p.add_argument('--report',type=Path,default=Path('test-results/performance-submission/performance.json'));args=p.parse_args()
    assert args.sizes==sorted(set(args.sizes)) and 0<max(args.sizes)<=50000
    name='performance_review_'+uuid4().hex;report={'synthetic_only':True,'shared_originals':100,'embedding':'disabled; lexical API and calendar benchmark','production_data_accessed':False,'actual_ai_calls':0,'rows':[]};container=None
    with psycopg.connect(ADMIN,autocommit=True) as db:
        assert db.execute('select current_database()').fetchone()[0]=='dropmyinfo_test'
        db.execute(sql.SQL('CREATE DATABASE {}').format(sql.Identifier(name)))
    try:
        with tempfile.TemporaryDirectory(prefix='dmi-performance-') as directory:
            root=Path(directory);cfg=Config(database_url=ADMIN.replace('postgresql://','postgresql+psycopg://').replace('/dropmyinfo_test','/'+name),data_dir=root,secrets_dir=root/'secrets',app_origin='http://testserver',dev=True,bootstrap_secret='performance-bootstrap',local_secret='performance-local',internal_secret='performance-worker',embeddings_enabled=False)
            app=create_app(cfg);container=app.state.container;c=container;client=TestClient(app)
            auth=client.post('/api/v1/owner/setup',headers={'Origin':'http://testserver'},json={'password':'isolated-performance-password','confirmation':'isolated-performance-password','bootstrap':'performance-bootstrap'});assert auth.status_code==201
            client.headers.update({'Origin':'http://testserver','X-CSRF-Token':auth.json()['csrf_token']})
            originals=[]
            for i in range(100):
                body=(f'가상검증 태그{i:03d} 보안 강의 설명. TLS는 통신을 보호한다.\n'+'검색·원본 보존을 확인하는 합성 본문입니다. '*20).encode();sha,size,temp=c.library.blobs.stage(BytesIO(body),100000);c.library.blobs.finalize(sha,temp);originals.append((sha,body.decode(),size))
            with c.repo.transaction() as tx:tx.conn.execute(insert(BLOBS),[{'sha256':s,'size':n} for s,_,n in originals])
            count=[0]
            def statement(*args):count[0]+=1
            event.listen(c.repo.engine,'before_cursor_execute',statement)
            previous=0
            for total in args.sizes:
                started=time.perf_counter()
                for first in range(previous,total,1000):
                    docs=[];revisions=[];indexes=[]
                    for i in range(first,min(first+1000,total)):
                        id,revision=str(uuid4()),str(uuid4());sha,body,size=originals[i%100]
                        block={'id':'b1','text':body,'kind':'paragraph','locator':{'kind':'paragraph','paragraph_id':'p1'}}
                        docs.append({'id':id,'title':f'가상검증 기록 {i:05d}','file_name':f'note-{i}.txt','mime':'text/plain','file_type':'TXT','source_type':'file','revision_id':revision,'sha256':sha,'size':size,'ai_allowed':False,'extraction_state':'READY','search_state':'LEXICAL_READY','ai_state':'SKIPPED_POLICY','summary':body[:240],'summary_kind':'excerpt','search_text':body,'blocks':[block],'topic_ids':[]})
                        revisions.append({'id':revision,'document_id':id,'sha256':sha,'size':size,'file_name':f'note-{i}.txt','mime':'text/plain','file_type':'TXT'})
                        indexes.append({'id':'calendar-index:v1:'+id,'value':{'schema_version':1,'extractor_version':EXTRACTOR_VERSION,'revision_id':revision,'document_version':1,'items':[]}})
                    with c.repo.transaction() as tx:tx.conn.execute(insert(DOCS),docs);tx.conn.execute(insert(REVISIONS),revisions);tx.conn.execute(insert(KV),indexes)
                previous=total
                row={'synthetic_documents':total,'seed_seconds':round(time.perf_counter()-started,3),'measurements':[]}
                for label,method,path,body in [('list','GET','/api/v1/documents',None),('specific-search','POST','/api/v1/search',{'query':'태그042'}),('broad-search','POST','/api/v1/search',{'query':'가상검증 보안'}),('no-match','POST','/api/v1/search',{'query':'우주선 연료 공급 장치'}),('calendar-warm','GET','/api/v1/calendar?month=2026-12',None)]:
                    times=[];queries=[]
                    for _ in range(3):
                        begin=time.perf_counter();initial=count[0];r=client.request(method,path,json=body) if body else client.request(method,path);times.append((time.perf_counter()-begin)*1000);queries.append(count[0]-initial);assert r.status_code==200,(label,r.status_code)
                        data=r.json()
                        if label=='specific-search':assert data['total']==total//100
                        if label=='broad-search':assert data['total']==total
                        if label=='no-match':assert data['total']==0
                        if label=='calendar-warm':assert data['items']==[] and data['pending_count']==0
                    metric={'operation':label,'median_ms':round(statistics.median(times),2),'max_ms':round(max(times),2),'sql_statements':queries};row['measurements'].append(metric);print(json.dumps({'documents':total,**metric}),flush=True)
                begin=time.perf_counter();saved=client.post('/api/v1/captures',json={'kind':'text','title':'합성 저장 지연 확인','content':'별도 가상 저장 본문','ai_allowed':False,'idempotency_key':'performance-save-'+str(total)});assert saved.status_code==201;row['save_ms']=round((time.perf_counter()-begin)*1000,2)
                d=saved.json();assert c.library.blobs.path(d['sha256']).is_file()
                begin=time.perf_counter();backup=c.backups.create();backup=c.backups.build(backup['id']);assert backup['state']=='READY';row['backup_seconds']=round(time.perf_counter()-begin,3);row['backup_bytes']=backup['size'];row['backup_documents']=backup['document_count'];row['peak_process_rss_mib']=round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss/(1024**2 if sys.platform=='darwin' else 1024),2)
                with c.repo.connection() as connection:row['database_bytes']=connection.execute(text('SELECT pg_database_size(current_database())')).scalar_one()
                report['rows'].append(row);args.report.parent.mkdir(parents=True,exist_ok=True);args.report.write_text(json.dumps(report,indent=2)+'\n')
            assert c.ai.request_count==0;print('Synthetic measurements complete; no AI calls',flush=True)
    finally:
        if container:container.repo.close()
        with psycopg.connect(ADMIN,autocommit=True) as db:
            assert name.startswith('performance_review_') and len(name)==51
            db.execute(sql.SQL('DROP DATABASE {} WITH (FORCE)').format(sql.Identifier(name)))
        report['disposable_database_removed']=True;args.report.parent.mkdir(parents=True,exist_ok=True);args.report.write_text(json.dumps(report,indent=2)+'\n')


if __name__=='__main__':main()
