from datetime import timedelta
from urllib.parse import urlsplit,parse_qs
import httpx
import pytest
from dropmyinfo.adapters.auth import utcnow
from dropmyinfo.domain.rules import AppError


def test_pkce_and_state_change_each_attempt(owner):
    ai=owner.app_container.ai;session=owner.get('/api/v1/app-state').json()['session_id']
    a=parse_qs(urlsplit(ai.begin(session)).query);b=parse_qs(urlsplit(ai.begin(session)).query)
    assert a['state']!=b['state'] and a['nonce']!=b['nonce']
    assert a['code_challenge_method']==['S256'] and 'code_verifier' not in a
    assert a['resource']==['https://api.openai.com/v1']
    with pytest.raises(AppError) as e:ai.callback({'state':a['state'][0]})
    assert e.value.code=='INVALID_OAUTH_STATE'


def ready(ai):
    ai.vault.write('account',{'subject':'test','client_id':'client-test','access_token':'non-real-test-token','scopes':['chatgpt.tokens.use.direct'],'model':'test-model','expires_at':(utcnow()+timedelta(hours=1)).isoformat()})
    ai.vault.write('cost-policy',{'client_id':'client-test','credits_disabled':True,'auto_purchase_disabled':True,'verified_until':(utcnow()+timedelta(hours=1)).isoformat()})


def test_credentials_are_encrypted_at_rest(owner):
    ai=owner.app_container.ai;ready(ai)
    assert b'non-real-test-token' not in (ai.vault.path/'account.enc').read_bytes()


@pytest.mark.parametrize('terminal,expected',[(None,'AI_INCOMPLETE'),('response.incomplete','AI_INCOMPLETE'),('response.failed','AI_INCOMPLETE'),('response.completed',None)])
def test_partial_stream_is_never_success_without_completed(owner,terminal,expected):
    import json
    ai=owner.app_container.ai;ready(ai);requests=[]
    def handler(req):
        requests.append(req)
        body=json.loads(req.content);assert body['store'] is False and body['tools']==[] and body['stream'] is True
        text='data: '+json.dumps({'type':'response.output_text.delta','delta':'테스트 답변 [c1]'})+'\n\n'
        if terminal:text+='data: '+json.dumps({'type':terminal})+'\n\n'
        return httpx.Response(200,text=text,headers={'content-type':'text/event-stream'})
    ai.http=httpx.Client(transport=httpx.MockTransport(handler))
    if expected:
        with pytest.raises(AppError) as e:ai.generate('instructions',[],'question')
        assert e.value.code==expected
    else:assert ai.generate('instructions',[],'question')=='테스트 답변 [c1]'
    assert len(requests)==1


def test_unverified_cost_never_sends_network_request(owner):
    ai=owner.app_container.ai;ready(ai);ai.vault.remove('cost-policy')
    def forbidden(req):pytest.fail('No upstream request may be sent')
    ai.http=httpx.Client(transport=httpx.MockTransport(forbidden))
    with pytest.raises(AppError) as e:ai.generate('',[],'test')
    assert e.value.code=='COST_POLICY_UNVERIFIED' and ai.request_count==0


def test_answer_uses_only_verified_citations_and_fixed_source_revision(owner):
    m=owner.app_container;ready(m.ai)
    doc=m.library.capture('text','브랜드 사례의 구체적인 근거 문단',idempotency_key='citation-source')
    scope=m.library.scope({'document_ids':[doc['id']]})
    answer=m.library.answer({'question':'근거가 무엇인가?','scope_id':scope['id'],'client_request_id':'citation-answer'})
    m.ai.generate=lambda *a,**kw:'구체적인 근거가 저장되어 있습니다. [c1]'
    m.maintenance.run_once()
    result=m.repo.kv_get('answer-result:'+answer['id'])
    assert result['state']=='READY' and result['citations'][0]['revision_id']==doc['revision_id']
    assert result['citations'][0]['document_id']==doc['id']


def test_unknown_citation_never_becomes_ready(owner):
    m=owner.app_container;ready(m.ai)
    doc=m.library.capture('text','원문 근거 문단',idempotency_key='citation-source')
    scope=m.library.scope({'document_ids':[doc['id']]})
    answer=m.library.answer({'question':'근거는?','scope_id':scope['id'],'client_request_id':'invalid-citation'})
    m.ai.generate=lambda *a,**kw:'없는 근거를 인용합니다. [c999]'
    m.maintenance.run_once()
    result=m.repo.kv_get('answer-result:'+answer['id'])
    assert result['state']=='FAILED' and result['error_code']=='INVALID_CITATION'


def test_ai_edit_returns_proposal_without_overwriting_note(owner):
    m=owner.app_container;ready(m.ai)
    n=m.library.save_annotation({'content':'기존 메모 본문','idempotency_key':'original-note'})
    r=m.library.edit_proposal({'content':n['content'],'selection_start':0,'selection_end':2,'instruction':'다듬어줘','client_request_id':'edit-1'})
    m.ai.generate=lambda *a,**kw:'개선한'
    m.maintenance.run_once()
    assert m.repo.kv_get('proposal:'+r['id'])['text']=='개선한'
    assert m.library.annotation(n['id'])['content']=='기존 메모 본문'


def test_policy_revoked_after_enqueue_excludes_source_before_inference(owner):
    m=owner.app_container;ready(m.ai)
    doc=m.library.capture('text','외부 전송에서 제외할 원문',idempotency_key='blocked-source')
    scope=m.library.scope({'document_ids':[doc['id']]})
    r=m.library.answer({'question':'무슨 내용인가?','scope_id':scope['id'],'client_request_id':'blocked-answer'})
    m.library.patch_document(doc['id'],{'expected_version':doc['version'],'ai_allowed':False})
    m.ai.generate=lambda *a,**kw:pytest.fail('Revoked document must not be sent')
    m.maintenance.run_once()
    assert m.repo.kv_get('answer-result:'+r['id'])['error_code']=='NO_EVIDENCE'



def test_cancelled_answer_cannot_be_published_by_late_completion(owner):
    m=owner.app_container;ready(m.ai)
    d=m.library.capture('text','답변을 위한 실제 근거',idempotency_key='cancel-source')
    scope=m.library.scope({'document_ids':[d['id']]})
    r=m.library.answer({'question':'요약','scope_id':scope['id'],'client_request_id':'cancel-answer'})
    def complete(*args,**kwargs):
        owner.post('/api/v1/answers/'+r['id']+'/cancel',json={})
        return '늦게 끝난 답변 [c1]'
    m.ai.generate=complete;m.maintenance.run_once()
    assert m.repo.kv_get('answer-result:'+r['id'])['state']=='CANCELLED'


def test_emoji_selection_preserves_browser_utf16_offsets(owner):
    m=owner.app_container;ready(m.ai)
    r=m.library.edit_proposal({'content':'😀 문장 수정','selection_start':3,'selection_end':5,'instruction':'간결하게','client_request_id':'emoji-edit'})
    assert m.repo.get('jobs',r['id'])['payload']['selected_text']=='문장'


def test_grounded_answer_requests_a_direct_explanation_before_details(owner):
    m=owner.app_container;ready(m.ai)
    d=m.library.capture('text','SSL은 서버와 클라이언트의 보안 연결에 쓰는 프로토콜이다.',idempotency_key='direct-definition')
    scope=m.library.scope({'document_ids':[d['id']]})
    a=m.library.answer({'question':'SSL이 뭐야?','scope_id':scope['id'],'client_request_id':'direct-definition'})
    prompts=[]
    def generate(instructions,context,question,delta):
        prompts.append(instructions)
        return 'SSL은 보안 연결에 쓰는 프로토콜입니다. [c1]'
    m.ai.generate=generate;m.maintenance.run_once()
    assert m.repo.kv_get('answer-result:'+a['id'])['state']=='READY'
    assert '첫 문장' in prompts[0] and '직접' in prompts[0] and '굵게' in prompts[0]
