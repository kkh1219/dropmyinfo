from datetime import datetime,timezone,timedelta
import io
import pytest


def file_document(owner):
    return owner.post('/api/v1/uploads',files={'file':('original.txt',b'original stored bytes','text/plain')},data={'idempotency_key':'worker-source'}).json()


def test_expired_lease_is_reclaimed_and_previous_worker_loses_ownership(owner):
    m=owner.app_container;d=m.library.capture('text','작업 소유권 검사',idempotency_key='lease')
    job=m.repo.claim(['INDEX'],'previous-worker');assert job
    assert m.worker.run_once() is False
    m.repo.update('jobs',job['id'],{'lease_until':datetime.now(timezone.utc)-timedelta(seconds=1)})
    assert m.worker.run_once() is True
    current=m.repo.get('jobs',job['id'])
    assert current['state']=='READY' and current['attempts']==2
    assert m.repo.heartbeat(job['id'],'previous-worker') is False


def test_parser_crash_retries_are_bounded_and_original_survives(owner):
    m=owner.app_container;d=file_document(owner)
    class CrashingParser:
        def extract(self,*args):raise RuntimeError('test-only parser crash')
    m.worker.parser=CrashingParser()
    for _ in range(3):
        job=m.repo.list('jobs',document_id=d['id'])[0]
        m.repo.update('jobs',job['id'],{'available_at':datetime.now(timezone.utc)-timedelta(seconds=1)})
        assert m.worker.run_once()
    job=m.repo.list('jobs',document_id=d['id'])[0]
    assert job['state']=='FAILED' and job['attempts']==3
    assert m.library.blobs.path(d['sha256']).read_bytes()==b'original stored bytes'


def test_deleted_document_is_not_published_by_late_extraction(owner):
    m=owner.app_container;d=file_document(owner)
    class LateParser:
        def extract(self,*args):
            m.library.trash(d['id'],m.library.document(d['id'])['version'])
            return {'state':'READY','blocks':[{'id':'b1','text':'late text','locator':{'page':1},'kind':'page'}],'warning':'','error_code':''}
    m.worker.parser=LateParser();m.worker.run_once()
    assert m.repo.list('jobs',document_id=d['id'])[0]['state']=='CANCELLED'
    assert m.library.documents()['total']==0
    assert not m.artifacts.folder(d['revision_id']).exists()


def test_manual_topics_survive_extraction_and_partial_text_is_searchable(owner):
    m=owner.app_container;d=file_document(owner);topic=m.library.create_topic('직접 지정한 주제')
    m.library.assign_topics(d['id'],{'expected_version':d['version'],'topic_ids':[topic['id']]})
    class PartialParser:
        def extract(self,*args):return {'state':'PARTIAL','blocks':[{'id':'b1','text':'브랜드 캠페인의 부분 추출 문단','locator':{'page':1},'kind':'page'}],'warning':'일부 페이지는 읽지 못했습니다.','error_code':''}
    m.worker.parser=PartialParser();m.worker.run_once();result=m.library.document(d['id'])
    assert result['topic_ids']==[topic['id']] and result['extraction_state']=='PARTIAL'
    assert m.library.search('캠페인')['items'][0]['id']==d['id']


def test_expired_password_ticket_is_erased_and_cannot_be_replayed(owner):
    m=owner.app_container;broker=m.worker.secrets;ticket=broker.put('only-for-this-parser')
    payload={'value':'only-for-this-parser','expires':(datetime.now(timezone.utc)-timedelta(seconds=1)).isoformat()}
    import json
    m.repo.kv_set('ephemeral:'+ticket,broker.cipher.encrypt(json.dumps(payload).encode()).decode())
    assert broker.take(ticket) is None and broker.take(ticket) is None
    assert m.repo.kv_get('ephemeral:'+ticket) is None


def test_restore_final_approval_is_local_single_use_and_revokes_sessions(owner):
    from urllib.parse import urlsplit,parse_qs
    m=owner.app_container;m.library.capture('text','복원할 자료',idempotency_key='restore-local')
    backup=m.backups.create();m.backups.build(backup['id']);restore=m.backups.upload(io.BytesIO((m.backups.root/(backup['id']+'.zip')).read_bytes()))
    r=owner.post('/api/v1/restores/'+restore['id']+'/intent',json={'nonce':restore['nonce'],'password':'test-owner-password'})
    assert r.status_code==200
    intent=parse_qs(urlsplit(r.json()['url']).query)['intent'][0]
    assert owner.get('/local/restore?intent='+intent).status_code==403
    assert owner.get('/local/restore?intent='+intent,headers={'X-DMI-Local':'test-local'}).status_code==200
    assert owner.post('/local/restore/activate',data={'intent':intent},headers={'X-DMI-Local':'test-local'}).status_code==403
    headers={'X-DMI-Local':'test-local','Origin':'http://127.0.0.1:8080'}
    assert owner.post('/local/restore/activate',data={'intent':intent},headers=headers).status_code==200
    assert m.repo.list('sessions')==[]
    assert owner.post('/local/restore/activate',data={'intent':intent},headers=headers).status_code==409
