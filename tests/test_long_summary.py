"""Synthetic AI only. Never sends subscription requests."""
import io,json
from datetime import datetime,timedelta,timezone
import pytest
from dropmyinfo.domain.rules import AppError


def source(owner, count=80, size=700):
    c=owner.app_container
    d=c.library.capture('text','장문 시험',idempotency_key='long-source',ai_allowed=True)
    blocks=[{'id':f'b{i}','text':f'SLIDE_{i:03} '+('보안 수업 내용 '*size)+(f' FINAL_TLS_080' if i==count else ''),'locator':{'slide':i},'kind':'slide'} for i in range(1,count+1)]
    d=c.repo.update('documents',d['id'],{'blocks':blocks,'search_text':'\n'.join(b['text'] for b in blocks),'extraction_state':'READY'})
    with c.repo.transaction() as tx:job=c.library.enqueue(tx,'SUMMARY',d)
    return c,d,job


class SyntheticAI:
    def __init__(self, fail_at=0):self.calls=[];self.fail_at=fail_at
    def status(self):return {'state':'READY','granted':True,'cost_policy':'VERIFIED_PLAN_ONLY'}
    def generate(self,instructions,context,question,*args):
        self.calls.append(context)
        if self.fail_at and len(self.calls)==self.fail_at:raise AppError('WAITING_LIMIT',status=429)
        text=json.dumps(context,ensure_ascii=False)
        marker=' TLS_FINAL_PRESENT' if 'FINAL_TLS_080' in text or 'TLS_FINAL_PRESENT' in text else ''
        return json.dumps({'summary':'문서 핵심 내용의 한국어 요약입니다.'+marker,'topics':['네트워크 보안']},ensure_ascii=False)


def test_all_80_slides_reach_ai_and_final_summary_with_bounded_inputs(owner):
    c,d,job=source(owner)
    fake=SyntheticAI();c.maintenance.ai=fake
    assert c.maintenance.run_once()
    sent=''.join(x.get('text','') for call in fake.calls for x in call if x.get('block_id'))
    for b in d['blocks']:assert b['text'] in sent
    assert all(len(json.dumps(call,ensure_ascii=False))<=12000 for call in fake.calls)
    result=c.library.document(d['id'])
    assert 'TLS_FINAL_PRESENT' in result['summary']
    assert result['analysis']['state']=='READY'
    assert result['analysis']['completed_parts']==result['analysis']['total_parts']>1
    assert result['analysis']['source_units']==80
    assert result['analysis']['coverage']=='extracted_text'
    assert c.repo.get('jobs',job['id'])['state']=='READY'
    assert c.ai.request_count==0


def test_single_huge_block_is_fully_split_without_losing_end(owner):
    c,d,job=source(owner,count=1,size=7000)
    fake=SyntheticAI();c.maintenance.ai=fake;c.maintenance.run_once()
    sent=''.join(x.get('text','') for call in fake.calls for x in call if x.get('block_id'))
    assert sent==d['blocks'][0]['text']
    assert c.library.document(d['id'])['analysis']['state']=='READY'


def test_short_document_uses_one_call_and_preserves_manual_topics(owner):
    c,d,job=source(owner,count=1,size=1)
    topic=c.library.create_topic('직접 분류')
    c.library.assign_topics(d['id'],{'expected_version':d['version'],'topic_ids':[topic['id']]})
    raw=c.library.blobs.path(d['sha256']).read_bytes()
    fake=SyntheticAI();c.maintenance.ai=fake;c.maintenance.run_once()
    result=c.library.document(d['id'])
    assert len(fake.calls)==1 and result['topic_ids']==[topic['id']]
    assert c.library.blobs.path(d['sha256']).read_bytes()==raw
    assert result['analysis']['total_parts']==1


def test_partial_map_results_resume_without_repeating_saved_calls(owner):
    c,d,job=source(owner,count=20)
    fake=SyntheticAI(fail_at=3);c.maintenance.ai=fake;c.maintenance.run_once()
    report=c.library.document(d['id'])['analysis']
    assert report['state']=='WAITING_LIMIT' and report['completed_parts']==2
    assert c.library.document(d['id'])['summary_kind']!='chatgpt'
    saved_calls=fake.calls[:2]
    c.repo.update('jobs',job['id'],{'state':'PENDING','available_at':datetime.now(timezone.utc)})
    resumed=SyntheticAI();c.maintenance.ai=resumed;c.maintenance.run_once()
    assert c.library.document(d['id'])['analysis']['state']=='READY'
    assert not any(call in resumed.calls for call in saved_calls)


@pytest.mark.parametrize('change',['policy','revision','cancel'])
def test_late_summary_cannot_publish_after_source_or_job_changes(owner,change):
    c,d,job=source(owner,count=1,size=1)
    class Late(SyntheticAI):
        def generate(self,*args):
            answer=super().generate(*args)
            if change=='policy':c.repo.update('documents',d['id'],{'ai_allowed':False})
            elif change=='revision':c.repo.update('documents',d['id'],{'revision_id':'changed-revision'})
            else:c.repo.update('jobs',job['id'],{'state':'CANCELLED'})
            return answer
    c.maintenance.ai=Late();c.maintenance.run_once()
    assert c.library.document(d['id'])['summary_kind']!='chatgpt'


def test_unverified_cost_sends_zero_real_requests_and_partial_extraction_is_not_full_file(owner):
    c,d,job=source(owner,count=2,size=1)
    c.repo.update('documents',d['id'],{'extraction_state':'PARTIAL','warning':'일부 이미지 추출 실패'})
    c.maintenance.run_once()
    assert c.ai.request_count==0
    assert c.library.document(d['id'])['analysis']['state']!='READY'
    c.repo.update('jobs',job['id'],{'state':'PENDING'})
    c.maintenance.ai=SyntheticAI();c.maintenance.run_once()
    report=c.library.document(d['id'])['analysis']
    assert report['extraction_state']=='PARTIAL' and report['coverage']=='extracted_text'


def test_completed_document_can_request_full_analysis_with_auth_csrf_and_idempotency(owner):
    c,d,job=source(owner,count=1,size=1)
    c.maintenance.ai=SyntheticAI();c.maintenance.run_once()
    c.library.ai=SyntheticAI()
    body={'expected_version':c.library.document(d['id'])['version'],'idempotency_key':'manual-full'}
    url=f"/api/v1/documents/{d['id']}/analyze"
    assert owner.post(url,json=body,headers={'X-CSRF-Token':'wrong'}).status_code==403
    a=owner.post(url,json=body);assert a.status_code==202,a.text
    b=owner.post(url,json=body);assert b.status_code==202 and b.json()['job_id']==a.json()['job_id']
    c.maintenance.run_once()
    assert c.library.document(d['id'])['analysis']['state']=='READY'


def test_manual_analysis_rejects_cost_blocked_stale_and_missing_content(owner):
    c,d,job=source(owner,count=1,size=1)
    url=f"/api/v1/documents/{d['id']}/analyze"
    body={'expected_version':d['version'],'idempotency_key':'manual'}
    assert owner.post(url,json=body).status_code==409
    c.library.ai=SyntheticAI()
    assert owner.post(url,json={**body,'expected_version':0}).status_code==409
    c.repo.update('documents',d['id'],{'blocks':[]})
    assert owner.post(url,json={**body,'expected_version':c.library.document(d['id'])['version']}).status_code==409


def test_backup_preserves_checkpoint_and_report_without_credentials(owner):
    c,d,job=source(owner,count=5)
    c.maintenance.ai=SyntheticAI(fail_at=2);c.maintenance.run_once()
    b=c.backups.create();c.backups.build(b['id'])
    _,snapshot=c.backups.validate(c.backups.root/(b['id']+'.zip'))
    keys={x['id'] for x in snapshot['settings_and_operations']}
    assert 'summary-checkpoint:v1:'+job['id'] in keys
    assert 'summary-report:v1:'+d['id'] in keys
    assert 'access_token' not in json.dumps(snapshot)


def test_malformed_ai_result_is_never_success(owner):
    c,d,job=source(owner,count=1,size=1)
    fake=SyntheticAI();fake.generate=lambda *a:'{"summary":"", "topics":[]}'
    c.maintenance.ai=fake;c.maintenance.run_once()
    assert c.repo.get('jobs',job['id'])['state']=='FAILED'
    assert c.library.document(d['id'])['summary_kind']!='chatgpt'


def test_map_reduction_is_hierarchical_and_bounded_for_many_part_summaries(owner):
    c,d,job=source(owner,count=80,size=300)
    fake=SyntheticAI()
    def long_result(instructions,context,question,*args):
        fake.calls.append(context)
        return json.dumps({'summary':'핵심 내용 설명. '*150,'topics':['네트워크 보안']},ensure_ascii=False)
    fake.generate=long_result;c.maintenance.ai=fake;c.maintenance.run_once()
    checkpoint=c.repo.kv_get('summary-checkpoint:v1:'+job['id'])
    assert any(k.startswith('r:1:') for k in checkpoint['nodes'])
    assert c.library.document(d['id'])['analysis']['state']=='READY'
    assert all(len(json.dumps(call,ensure_ascii=False))<=12000 for call in fake.calls)


@pytest.mark.parametrize('kind',['PPTX','PDF'])
def test_real_80_page_files_extract_and_all_pages_are_sent(owner,tmp_path,kind):
    c=owner.app_container
    p=tmp_path/('course.'+kind.lower())
    if kind=='PPTX':
        from pptx import Presentation
        from pptx.util import Inches
        deck=Presentation()
        for i in range(1,81):
            slide=deck.slides.add_slide(deck.slide_layouts[6])
            slide.shapes.add_textbox(Inches(1),Inches(1),Inches(7),Inches(2)).text=f'COURSE_PAGE_{i:03} Security class, authentication and encryption. '+('FINAL_TLS_080' if i==80 else 'Network introduction.')
        deck.save(p)
    else:
        from pypdf import PdfWriter
        from pypdf.generic import DictionaryObject,NameObject,DecodedStreamObject
        writer=PdfWriter()
        font=DictionaryObject({NameObject('/Type'):NameObject('/Font'),NameObject('/Subtype'):NameObject('/Type1'),NameObject('/BaseFont'):NameObject('/Helvetica')})
        for i in range(1,81):
            page=writer.add_blank_page(612,792)
            page[NameObject('/Resources')]=DictionaryObject({NameObject('/Font'):DictionaryObject({NameObject('/F1'):font})})
            stream=DecodedStreamObject();stream.set_data((f'BT /F1 12 Tf 40 720 Td (COURSE_PAGE_{i:03} Security network course. '+('FINAL_TLS_080' if i==80 else 'Authentication and encryption.')+') Tj ET').encode())
            page[NameObject('/Contents')]=stream
        writer.write(p)
    from dropmyinfo.adapters.parsers import DocumentParser
    parsed=DocumentParser().extract(p,kind)
    assert parsed['state']=='READY',parsed['warning']
    assert len({b['locator'].get('slide',b['locator'].get('page')) for b in parsed['blocks']})==80
    with p.open('rb') as f:d=c.library.ingest(f,p.name,'application/octet-stream','real-80',ai_allowed=True)
    d=c.repo.update('documents',d['id'],{'blocks':parsed['blocks'],'search_text':'\n'.join(b['text'] for b in parsed['blocks']),'extraction_state':'READY'})
    with c.repo.transaction() as tx:job=c.library.enqueue(tx,'SUMMARY',d)
    c.maintenance.ai=SyntheticAI();c.maintenance.run_once()
    assert c.library.document(d['id'])['analysis']['source_units']==80
    sent=''.join(x.get('text','') for call in c.maintenance.ai.calls for x in call if x.get('block_id'))
    for i in range(1,81):assert f'COURSE_PAGE_{i:03}' in sent
    assert 'TLS_FINAL_PRESENT' in c.library.document(d['id'])['summary']


def test_permanent_delete_removes_analysis_cache(owner):
    c,d,job=source(owner,count=1,size=1)
    c.maintenance.ai=SyntheticAI();c.maintenance.run_once()
    current=c.library.document(d['id']);c.library.trash(d['id'],current['version'])
    c.library.purge(d['id'],c.repo.get('documents',d['id'])['version'])
    assert c.maintenance.run_once()
    assert c.repo.kv_get('summary-checkpoint:v1:'+job['id']) is None
    assert c.repo.kv_get('summary-report:v1:'+d['id']) is None


def test_manual_resume_keeps_same_job_and_does_not_resend_completed_parts(owner):
    c,d,job=source(owner,count=12,size=300)
    failed=SyntheticAI(fail_at=2);c.maintenance.ai=failed;c.maintenance.run_once()
    assert c.library.document(d['id'])['analysis']['state']=='WAITING_LIMIT'
    c.library.ai=SyntheticAI()
    body={'expected_version':c.library.document(d['id'])['version'],'idempotency_key':'resume-cached'}
    r=owner.post(f"/api/v1/documents/{d['id']}/analyze",json=body)
    assert r.status_code==202 and r.json()['job_id']==job['id']
    resumed=SyntheticAI();c.maintenance.ai=resumed;c.maintenance.run_once()
    assert failed.calls[0] not in resumed.calls
    assert c.library.document(d['id'])['analysis']['state']=='READY'


def test_analysis_endpoint_requires_login(client):
    assert client.post('/api/v1/documents/private/analyze',json={}).status_code==401
