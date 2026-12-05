from datetime import datetime,timezone,timedelta
import pytest
from dropmyinfo.domain.rules import AppError


def test_experiments_require_owner_login(client):
    assert client.get('/api/v1/experiments').status_code==401


def test_new_experiment_defaults_off_and_cannot_be_called_directly(owner):
    result=owner.get('/api/v1/experiments').json()
    assert result['version']==1 and result['flags']['rediscovery'] is False
    assert owner.get('/api/v1/experiments/rediscovery').status_code==404


def test_only_registered_boolean_flags_can_be_changed(owner):
    for flags in [{'not-registered':True},{'rediscovery':'true'}]:
        r=owner.patch('/api/v1/experiments/settings',json={'expected_version':1,'flags':flags})
        assert r.status_code==422


def test_flags_are_versioned_and_survive_new_service_instance(owner):
    from dropmyinfo.application.experiments import ExperimentService
    r=owner.patch('/api/v1/experiments/settings',json={'expected_version':1,'flags':{'rediscovery':True}})
    assert r.status_code==200
    assert ExperimentService(owner.app_container.repo).catalog()['flags']['rediscovery'] is True
    assert owner.patch('/api/v1/experiments/settings',json={'expected_version':1,'flags':{'rediscovery':False}}).status_code==409


def test_rediscovery_excludes_trash_recent_items_and_has_no_ai_call(owner):
    from dropmyinfo.application.experiments import ExperimentService
    m=owner.app_container
    old=m.library.capture('text','오래된 기획 참고 자료',idempotency_key='old')
    recent=m.library.capture('text','오늘 넣은 자료',idempotency_key='new')
    gone=m.library.capture('text','휴지통의 자료',idempotency_key='trash')
    fixed=datetime(2026,11,25,tzinfo=timezone.utc)
    for d in [old,gone]:m.repo.update('documents',d['id'],{'created_at':fixed-timedelta(days=30)})
    m.repo.update('documents',recent['id'],{'created_at':fixed})
    m.library.trash(gone['id'],m.library.document(gone['id'])['version'])
    service=ExperimentService(m.repo,clock=lambda:fixed);service.configure({'expected_version':1,'flags':{'rediscovery':True}})
    result=service.rediscover(7)
    assert [d['id'] for d in result['items']]==[old['id']]
    assert 'blocks' not in result['items'][0] and 'search_text' not in result['items'][0]
    assert result['items'][0]['reason']=='저장한 지 30일이 지난 자료입니다.'
    assert m.ai.request_count==0


def test_turning_experiment_off_keeps_originals_and_blocks_endpoint(owner):
    m=owner.app_container;d=m.library.capture('text','보존할 자료',idempotency_key='preserve')
    owner.patch('/api/v1/experiments/settings',json={'expected_version':1,'flags':{'rediscovery':True}})
    owner.patch('/api/v1/experiments/settings',json={'expected_version':2,'flags':{'rediscovery':False}})
    assert owner.get('/api/v1/experiments/rediscovery').status_code==404
    assert m.library.blobs.path(d['sha256']).exists()
    assert m.library.document(d['id'])['title']==d['title']


@pytest.mark.parametrize('days',[-1,36601,True,'7'])
def test_age_filter_rejects_invalid_values(owner,days):
    from dropmyinfo.application.experiments import ExperimentService
    service=ExperimentService(owner.app_container.repo);service.configure({'expected_version':1,'flags':{'rediscovery':True}})
    with pytest.raises(AppError) as e:service.rediscover(days)
    assert e.value.status==422


def test_experiment_configuration_is_part_of_full_backup_snapshot(owner):
    from dropmyinfo.application.experiments import ExperimentService
    m=owner.app_container;ExperimentService(m.repo).configure({'expected_version':1,'flags':{'rediscovery':True}})
    with m.repo.transaction() as tx:snapshot=tx.snapshot()
    settings=next(row for row in snapshot['settings_and_operations'] if row['id']=='experiment-settings')
    assert settings['value']=={'version':2,'flags':{'rediscovery':True}}
