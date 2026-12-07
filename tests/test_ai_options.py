from datetime import timedelta
import json
import httpx
import pytest
from dropmyinfo.adapters.auth import utcnow,ChatGPTGateway
from dropmyinfo.domain.rules import AppError


def connected(ai, verified=False):
    ai.vault.write('account',{'subject':'test','client_id':'options-client','access_token':'synthetic-test-token','scopes':['chatgpt.tokens.use.direct'],'model':'gpt-6-luna','expires_at':(utcnow()+timedelta(hours=1)).isoformat()})
    if verified:
        ai.vault.write('cost-policy',{'client_id':'options-client','credits_disabled':True,'auto_purchase_disabled':True,'verified_until':(utcnow()+timedelta(hours=1)).isoformat()})


def test_options_require_auth(client):
    assert client.get('/api/v1/ai/options').status_code==401


def test_options_require_csrf(owner):
    assert owner.patch('/api/v1/ai/options',json={'expected_version':1,'reasoning_effort':'low'},headers={'X-CSRF-Token':'wrong'}).status_code==403


def test_efficiency_defaults_and_persisted_options_do_not_approve_cost(owner):
    ai=owner.app_container.ai;connected(ai)
    view=owner.get('/api/v1/ai/options')
    assert view.status_code==200
    data=view.json()
    assert data['schema_version']==2 and data['reasoning_effort']=='low' and data['max_output_tokens']==2048 and data['daily_request_limit'] is None and data['fallback_policy']=='disabled'
    r=owner.patch('/api/v1/ai/options',json={'expected_version':data['version'],'reasoning_effort':'medium','max_output_tokens':4096,'daily_request_limit':10})
    assert r.status_code==200
    assert r.json()['version']==2
    fresh=ChatGPTGateway(ai.vault,ai.repo)
    assert fresh.options()['reasoning_effort']=='medium' and fresh.options()['daily_request_limit']==10
    assert fresh.status()['cost_policy']=='UNVERIFIED'
    ai.http=httpx.Client(transport=httpx.MockTransport(lambda r: pytest.fail('Unverified cost must never send a request')))
    with pytest.raises(AppError) as error:ai.generate('',[],'test')
    assert error.value.code=='COST_POLICY_UNVERIFIED' and ai.request_count==0


@pytest.mark.parametrize('patch',[{'reasoning_effort':'ultra'},{'reasoning_effort':[]},{'reasoning_effort':{}},{'max_output_tokens':0},{'max_output_tokens':True},{'daily_request_limit':51},{'daily_request_limit':False},{'fallback_policy':'paid'},{'api_key':'not-allowed'}])
def test_invalid_or_paid_options_are_rejected_without_mutation(owner,patch):
    before=owner.get('/api/v1/ai/options').json()
    result=owner.patch('/api/v1/ai/options',json={'expected_version':1,**patch})
    assert result.status_code==422
    assert owner.get('/api/v1/ai/options').json()==before


def test_options_reject_stale_or_missing_versions(owner):
    assert owner.patch('/api/v1/ai/options',json={'expected_version':1,'reasoning_effort':'high'}).status_code==200
    assert owner.patch('/api/v1/ai/options',json={'expected_version':1,'reasoning_effort':'low'}).status_code==409
    assert owner.patch('/api/v1/ai/options',json={'reasoning_effort':'low'}).status_code==409
    assert owner.get('/api/v1/ai/options').json()['reasoning_effort']=='high'


def test_generate_applies_low_and_output_budget_without_model_fallback(owner):
    ai=owner.app_container.ai;connected(ai,True);calls=[]
    def handler(request):
        calls.append(json.loads(request.content))
        return httpx.Response(200,text='data: '+json.dumps({'type':'response.output_text.delta','delta':'{"summary":"짧은 요약","topics":[]}'})+'\n\ndata: '+json.dumps({'type':'response.completed'})+'\n\n',headers={'content-type':'text/event-stream'})
    ai.http=httpx.Client(transport=httpx.MockTransport(handler))
    ai.generate('json',[],'classify')
    assert len(calls)==1 and calls[0]['model']=='gpt-6-luna'
    assert calls[0]['reasoning']=={'effort':'low'} and calls[0]['max_output_tokens']==2048
    assert calls[0]['tools']==[] and calls[0]['store'] is False


def test_daily_request_budget_and_upstream_limit_never_switch_model(owner):
    ai=owner.app_container.ai;connected(ai,True)
    owner.patch('/api/v1/ai/options',json={'expected_version':1,'daily_request_limit':1})
    calls=[]
    def limited(request):calls.append(json.loads(request.content));return httpx.Response(429)
    ai.http=httpx.Client(transport=httpx.MockTransport(limited))
    for _ in range(2):
        with pytest.raises(AppError) as error:ai.generate('',[],'test')
        assert error.value.code=='WAITING_LIMIT'
    assert len(calls)==1 and calls[0]['model']=='gpt-6-luna'


def test_ai_options_are_in_full_backup_without_credentials(owner):
    owner.patch('/api/v1/ai/options',json={'expected_version':1,'reasoning_effort':'low'})
    c=owner.app_container
    backup=c.backups.create();c.backups.build(backup['id'])
    _,snapshot=c.backups.validate(c.backups.root/(backup['id']+'.zip'))
    kv={r['id']:r['value'] for r in snapshot['settings_and_operations']}
    assert kv['ai-options:v1']['reasoning_effort']=='low'
    assert 'access_token' not in json.dumps(snapshot)


def test_unlimited_local_requests_keep_accounting_and_provider_limits(owner):
    ai=owner.app_container.ai;connected(ai,True)
    result=owner.patch('/api/v1/ai/options',json={'expected_version':1,'daily_request_limit':None})
    assert result.status_code==200 and result.json()['daily_request_limit'] is None
    from dropmyinfo.adapters.auth import utcnow
    usage_key='ai-daily:'+utcnow().date().isoformat();ai.repo.kv_set(usage_key,900)
    calls=[]
    def limited(request):calls.append(request);return httpx.Response(429)
    ai.http=httpx.Client(transport=httpx.MockTransport(limited))
    with pytest.raises(AppError) as error:ai.generate('',[],'synthetic')
    assert error.value.code=='WAITING_LIMIT'
    assert len(calls)==1 and ai.status()['daily_requests_used']==901
    assert json.loads(calls[0].content)['model']=='gpt-6-luna'


def test_legacy_daily_limit_remains_valid_and_can_be_explicitly_disabled(owner):
    ai=owner.app_container.ai
    ai.repo.kv_set('ai-options:v1',{'schema_version':1,'version':7,'reasoning_effort':'low','max_output_tokens':2048,'daily_request_limit':10,'fallback_policy':'disabled'})
    assert ai.options()['daily_request_limit']==10
    value=ai.update_options({'expected_version':7,'daily_request_limit':None})
    assert value['schema_version']==2 and value['version']==8
    assert ai.status()['cost_policy']=='UNVERIFIED'
