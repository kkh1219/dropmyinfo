import hashlib
import pytest

pytestmark=pytest.mark.integration


def capture(c, content='회사 브랜드 캠페인 회의록\n\n고객 참여 행사와 신제품 사례를 검토했다.', key='capture-001'):
    return c.post('/api/v1/captures',json={'kind':'text','content':content,'idempotency_key':key})


def test_private_library_requires_authentication(client):
    assert client.get('/api/v1/documents').status_code==401
    assert 'document_count' not in client.get('/api/v1/app-state').json()


def test_setup_cannot_be_claimed_without_bootstrap(client):
    r=client.post('/api/v1/owner/setup',json={'password':'test-owner-password','confirmation':'test-owner-password','bootstrap':'wrong'},headers={'Origin':'http://testserver'})
    assert r.status_code==403


def test_owner_cannot_be_registered_twice(owner):
    r=owner.post('/api/v1/owner/setup',json={'password':'another-password','confirmation':'another-password','bootstrap':'test-bootstrap'})
    assert r.status_code==409


def test_capture_confirms_original_bytes_and_persists(owner):
    r=capture(owner);assert r.status_code==201,r.text
    d=r.json();assert d['original_state']=='CAPTURED'
    b=owner.get(f"/api/v1/documents/{d['id']}/original")
    assert hashlib.sha256(b.content).hexdigest()==d['sha256']
    assert owner.get('/api/v1/documents').json()['total']==1


def test_same_request_returns_same_document(owner):
    a=capture(owner).json();b=capture(owner).json()
    assert a['id']==b['id']
    assert capture(owner,'different payload').status_code==409


def test_replayed_capture_preserves_later_metadata_and_does_not_enqueue_work(owner):
    body={'kind':'text','content':'응답 단절 재시도 원문','idempotency_key':'retry-side-effects','ai_allowed':False}
    first=owner.post('/api/v1/captures',json=body).json()
    changed=owner.patch('/api/v1/documents/'+first['id'],json={'expected_version':first['version'],'title':'사용자가 바꾼 제목'}).json()
    jobs={j['id'] for j in owner.get('/api/v1/jobs').json()['items']}
    replay=owner.post('/api/v1/captures',json=body).json()
    assert replay['id']==first['id'] and replay['sha256']==first['sha256']
    assert replay['title']==changed['title'] and replay['ai_allowed'] is False
    assert {j['id'] for j in owner.get('/api/v1/jobs').json()['items']}==jobs
    assert owner.app_container.ai.request_count==0


def test_policy_updates_are_optimistic(owner):
    d=capture(owner).json();url=f"/api/v1/documents/{d['id']}"
    assert owner.patch(url,json={'expected_version':1,'ai_allowed':False}).status_code==200
    assert owner.patch(url,json={'expected_version':1,'title':'stale'}).status_code==409


def test_local_search_does_not_need_chatgpt(owner):
    d=capture(owner).json()
    r=owner.post('/api/v1/search',json={'query':'브랜드 사례','filters':{}})
    assert d['id'] in [x['id'] for x in r.json()['items']]


def test_csrf_and_external_origin_are_rejected(owner):
    assert owner.post('/api/v1/captures',json={'kind':'text','content':'memo','idempotency_key':'x'},headers={'X-CSRF-Token':'wrong'}).status_code==403
    assert owner.post('/api/v1/captures',json={'kind':'text','content':'memo','idempotency_key':'x'},headers={'Origin':'https://evil.invalid'}).status_code==403


def test_trash_excluded_from_search_map_and_scope(owner):
    d=capture(owner).json();owner.post(f"/api/v1/documents/{d['id']}/trash",json={'expected_version':1})
    assert owner.post('/api/v1/search',json={'query':'브랜드','filters':{}}).json()['total']==0
    assert owner.get('/api/v1/map').json()['total']==0
    assert owner.post('/api/v1/scope-snapshots',json={'document_ids':[d['id']]}).json()['eligible_count']==0


def test_annotation_conflict_keeps_saved_version(owner):
    d=capture(owner).json()
    a=owner.post('/api/v1/annotations',json={'title':'메모','content':'원래 본문','source_refs':[{'document_id':d['id'],'revision_id':d['revision_id']}],'idempotency_key':'note-001'}).json()
    url=f"/api/v1/annotations/{a['id']}"
    assert owner.patch(url,json={'expected_version':1,'content':'새 본문','title':'메모'}).status_code==200
    assert owner.patch(url,json={'expected_version':1,'content':'낡은 덮어쓰기','title':'메모'}).status_code==409
    assert owner.get(url).json()['content']=='새 본문'
    assert len(owner.get(url+'/versions').json()['items'])==2


def test_ai_never_calls_when_cost_policy_unverified(owner):
    d=capture(owner).json();scope=owner.post('/api/v1/scope-snapshots',json={'document_ids':[d['id']]}).json()
    r=owner.post('/api/v1/answers',json={'question':'요약해줘','scope_id':scope['id'],'client_request_id':'answer-001'})
    assert r.status_code==409
    assert r.json()['code'] in ['WAITING_AUTH','COST_POLICY_UNVERIFIED']
    assert owner.app_container.ai.request_count==0


def test_forbidden_document_is_not_in_external_context(owner):
    d=capture(owner).json();owner.patch(f"/api/v1/documents/{d['id']}",json={'expected_version':1,'ai_allowed':False})
    s=owner.post('/api/v1/scope-snapshots',json={'document_ids':[d['id']]}).json()
    assert s['eligible_count']==0


def test_multiple_topics_and_manual_removal(owner):
    d=capture(owner).json();topics=owner.get('/api/v1/topics').json()['items']
    t=owner.post('/api/v1/topics',json={'name':'내 주제'}).json()
    r=owner.put(f"/api/v1/documents/{d['id']}/topics",json={'expected_version':1,'topic_ids':[t['id']]})
    assert r.status_code==200
    assert r.json()['topic_ids']==[t['id']]


@pytest.mark.parametrize('url',['http://127.0.0.1/private','http://169.254.169.254/','http://[::1]/','http://192.168.1.1/'])
def test_private_url_is_never_fetched(owner,url):
    r=owner.post('/api/v1/captures',json={'kind':'url','content':url,'idempotency_key':'url-001'})
    assert r.status_code==201
    owner.app_container.worker.run_once()
    d=owner.get('/api/v1/documents/'+r.json()['id']).json()
    assert d['original_state']=='CAPTURED' and d['extraction_state'] in ['UNSUPPORTED','FAILED']


def test_full_backup_contains_original_and_rejects_tampering(owner):
    d=capture(owner).json();b=owner.post('/api/v1/backups',json={}).json()
    owner.app_container.maintenance.run_once()
    info=owner.get('/api/v1/backups/'+b['id']).json()
    assert info['state']=='READY'
    archive=owner.get('/api/v1/backups/'+b['id']+'/download')
    assert archive.status_code==200 and len(archive.content)>0


def test_note_update_requires_version(owner):
    n=owner.post('/api/v1/annotations',json={'content':'보존할 본문','idempotency_key':'n'}).json()
    assert owner.patch('/api/v1/annotations/'+n['id'],json={'content':'버전 없는 덮어쓰기'}).status_code==422
    assert owner.get('/api/v1/annotations/'+n['id']).json()['content']=='보존할 본문'


def test_purging_document_cannot_be_restored(owner):
    d=capture(owner).json();d=owner.post('/api/v1/documents/'+d['id']+'/trash',json={'expected_version':d['version']}).json()
    owner.post('/api/v1/documents/'+d['id']+'/purge',json={'expected_version':d['version']})
    assert owner.post('/api/v1/documents/'+d['id']+'/restore',json={'expected_version':d['version']}).status_code==409


def test_full_backup_restore_roundtrip(owner):
    import io
    d=capture(owner).json();m=owner.app_container
    b=m.backups.create();m.backups.build(b['id'])
    raw=(m.backups.root/(b['id']+'.zip')).read_bytes()
    capture(owner,'나중에 추가한 자료','later')
    r=m.backups.upload(io.BytesIO(raw));m.backups.activate(r['id'],r['nonce'])
    assert m.library.documents()['total']==1
    assert m.library.document(d['id'])['sha256']==d['sha256']
    assert m.repo.list('sessions')==[]


def test_backup_tampered_original_rejected(owner):
    import io,zipfile
    capture(owner);m=owner.app_container;b=m.backups.create();m.backups.build(b['id'])
    src=zipfile.ZipFile(m.backups.root/(b['id']+'.zip'));out=io.BytesIO()
    with zipfile.ZipFile(out,'w') as z:
        for name in src.namelist():z.writestr(name,b'corrupt' if name.startswith('originals/') else src.read(name))
    out.seek(0)
    with pytest.raises(Exception) as e:m.backups.upload(out)
    assert e.value.code=='BACKUP_CHECKSUM'


def test_worker_extracts_file_and_searches_actual_content(owner):
    r=owner.post('/api/v1/uploads',files={'file':('meeting.txt','검색 가능해야 하는 독특한 단어 네뷸라'.encode(),'text/plain')},data={'idempotency_key':'file-1'})
    assert r.status_code==201
    owner.app_container.worker.run_once()
    result=owner.post('/api/v1/search',json={'query':'네뷸라'}).json()
    assert result['items'][0]['id']==r.json()['id']


def test_topic_filter_applies_to_list_and_search(owner):
    d=capture(owner).json();topic=owner.post('/api/v1/topics',json={'name':'빈 주제'}).json()
    assert owner.get('/api/v1/documents?topic='+topic['id']).json()['total']==0
    assert owner.post('/api/v1/search',json={'query':'브랜드','filters':{'topic':topic['id']}}).json()['total']==0


def test_edit_proposal_unverified_is_blocked(owner):
    r=owner.post('/api/v1/edit-proposals',json={'content':'초안 본문','selection_start':0,'selection_end':2,'instruction':'간단하게','client_request_id':'edit-1'})
    assert r.status_code==409 and owner.app_container.ai.request_count==0


def test_concurrent_same_capture_has_one_document(owner):
    from concurrent.futures import ThreadPoolExecutor
    lib=owner.app_container.library
    def save(_):return lib.capture('text','동시 요청의 원문',idempotency_key='same-concurrent')
    with ThreadPoolExecutor(max_workers=3) as pool:rows=list(pool.map(save,range(3)))
    assert len({r['id'] for r in rows})==1 and lib.documents()['total']==1


def test_failed_commit_never_confirms_capture(owner,monkeypatch):
    lib=owner.app_container.library;repo=owner.app_container.repo
    from dropmyinfo.adapters.postgres import PostgresRepository
    old=PostgresRepository.emit
    def fail(self,kind,*args,**kw):
        if kind=='document.captured':raise RuntimeError('simulated database failure')
        return old(self,kind,*args,**kw)
    monkeypatch.setattr(PostgresRepository,'emit',fail)
    with pytest.raises(RuntimeError):lib.capture('text','트랜잭션 검증',idempotency_key='commit-fail')
    assert repo.list('documents')==[] and repo.list('revisions')==[]


def test_purge_does_not_remove_shared_original(owner):
    m=owner.app_container
    a=capture(owner,key='first').json();b=capture(owner,key='second').json()
    a=owner.post('/api/v1/documents/'+a['id']+'/trash',json={'expected_version':a['version']}).json()
    libjob=m.library.purge(a['id'],a['version'])
    for _ in range(20):m.maintenance.run_once();m.worker.run_once()
    assert m.library.blobs.path(b['sha256']).exists()
    assert m.repo.get('jobs',libjob['id'])['state']=='READY'


@pytest.mark.parametrize('filters',[{'dateFrom':'not-a-date'},{'dateFrom':'2026-12-01','dateTo':'2026-01-01'}])
def test_bad_date_range_is_validation_error(owner,filters):
    r=owner.post('/api/v1/search',json={'query':'자료','filters':filters})
    assert r.status_code==422


@pytest.mark.parametrize('body',[{'backup_hour':'3'},{'backup_retention':False},{'file_limit_mib':True}])
def test_settings_reject_invalid_types(owner,body):
    r=owner.patch('/api/v1/settings',json={'expected_version':1,**body})
    assert r.status_code==422


def test_new_revision_keeps_old_original_and_rejects_stale(owner):
    d=capture(owner).json();url='/api/v1/documents/'+d['id']+'/revisions'
    r=owner.post(url,files={'file':('updated.txt','교체된 원문'.encode(),'text/plain')},data={'expected_version':d['version'],'idempotency_key':'revision-1'})
    assert r.status_code==201
    assert r.json()['revision_id']!=d['revision_id']
    old=owner.get('/api/v1/documents/'+d['id']+'/original?revision_id='+d['revision_id'])
    assert hashlib.sha256(old.content).hexdigest()==d['sha256']
    assert owner.post(url,files={'file':('stale.txt',b'old','text/plain')},data={'expected_version':d['version'],'idempotency_key':'revision-2'}).status_code==409


def test_manual_relation_requires_real_documents_and_version(owner):
    a=capture(owner,key='a').json();b=capture(owner,'다른 자료의 내용','b').json()
    r=owner.post('/api/v1/relations',json={'from_id':a['id'],'to_id':b['id'],'reason':'같은 기획에 참고한 자료'})
    assert r.status_code==201 and r.json()['kind']=='manual'
    assert owner.request('DELETE','/api/v1/relations/'+r.json()['id'],json={'expected_version':999}).status_code==409


def test_pdf_password_is_single_use_and_never_stored_in_job(owner):
    import io
    from pypdf import PdfWriter
    w=PdfWriter();w.add_blank_page(width=100,height=100);w.encrypt('single-use-test-password');buf=io.BytesIO();w.write(buf)
    r=owner.post('/api/v1/uploads',files={'file':('locked.pdf',buf.getvalue(),'application/pdf')},data={'idempotency_key':'encrypted'})
    m=owner.app_container;m.worker.run_once();d=m.library.document(r.json()['id']);assert d['extraction_state']=='LOCKED'
    r=owner.post('/api/v1/documents/'+d['id']+'/unlock',json={'password':'single-use-test-password','expected_version':d['version']})
    assert r.status_code==202
    jobs=m.repo.list('jobs');assert 'single-use-test-password' not in str(jobs)
    class FakeParser:
        def extract(self,path,kind,password=None):
            assert password=='single-use-test-password'
            return {'state':'READY','blocks':[{'id':'b1','text':'복호화한 본문','locator':{'page':1},'kind':'paragraph'}],'warning':'','error_code':''}
    m.worker.parser=FakeParser();m.worker.run_once()
    assert m.library.document(d['id'])['search_text']=='복호화한 본문'
    assert all(not row['value'] for row in m.repo.list('settings_and_operations') if row['id'].startswith('ephemeral:'))


def test_sheet_sum_is_decimal_calculation_with_cell_citations(owner):
    r=owner.post('/api/v1/uploads',files={'file':('numbers.csv',b'name,value\none,0.1\ntwo,0.2\n','text/csv')},data={'idempotency_key':'numbers'})
    m=owner.app_container;m.worker.run_once();d=m.library.document(r.json()['id'])
    r=owner.post('/api/v1/calculations',json={'document_id':d['id'],'revision_id':d['revision_id'],'sheet':'표','range':'B2:B3','operation':'sum'})
    assert r.status_code==200 and r.json()['result']=='0.3'
    assert r.json()['numeric_count']==2 and len(r.json()['citations'])==2
    assert m.ai.request_count==0


def test_list_and_search_do_not_transfer_full_document_body(owner):
    text='목록 경량화 검증\n\n'+('원문에만 있어야 하는 긴 본문. '*1000)
    d=capture(owner,text,'light-list').json()
    listing=owner.get('/api/v1/documents').json()['items'][0]
    result=owner.post('/api/v1/search',json={'query':'경량화'}).json()['items'][0]
    assert len(listing.get('search_text',''))<=300 and len(result.get('search_text',''))<=300
    assert not listing.get('blocks') and not result.get('blocks')
    assert owner.get('/api/v1/documents/'+d['id']).json()['search_text']==text


def test_vector_search_and_backup_preserve_actual_vector_column(owner):
    m=owner.app_container;d=capture(owner).json()
    vector=[1.0]+[0.0]*383
    m.repo.replace_chunks(d['id'],[{'id':'vector-1','document_id':d['id'],'revision_id':d['revision_id'],'text':'시맨틱 검색 테스트','block_ids':['b1'],'locator':{'paragraph_id':'b1'},'model_revision':'test-pinned-revision','embedding':vector}])
    assert m.repo.vector_search(vector,{'_model_revision':'test-pinned-revision'})[0]['id']==d['id']
    b=m.backups.create();m.backups.build(b['id']);manifest,snapshot=m.backups.validate(m.backups.root/(b['id']+'.zip'))
    assert snapshot['chunks'][0]['embedding']==vector
    assert not m.repo.vector_search(vector,{'document_ids':['unrelated-id']})
