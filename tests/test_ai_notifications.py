"""Only synthetic generation is used; no subscription or external request."""
import pytest
from dropmyinfo.domain.rules import AppError


def summary_job(owner):
    c=owner.app_container
    doc=c.library.capture('text','알림 시험용 원문',idempotency_key='notification-source',ai_allowed=True)
    with c.repo.transaction() as tx:
        job=c.library.enqueue(tx,'SUMMARY',c.repo.get('documents',doc['id']))
    return c,doc,job


def test_summary_events_include_stage_and_only_complete_after_summary_commit(owner):
    c,doc,job=summary_job(owner)
    class SyntheticAI:
        def status(self):return {'state':'READY'}
        def generate(self,*args):return '{"summary":"검증된 시험 요약","topics":[]}'
    c.maintenance.ai=SyntheticAI()
    assert c.maintenance.run_once()
    events=[e['data'] for e in c.repo.events() if e['kind']=='job.changed' and e['data'].get('job_id')==job['id']]
    assert [(e.get('stage'),e['state']) for e in events]==[('SUMMARY','RUNNING'),('SUMMARY','READY')]
    assert c.repo.get('documents',doc['id'])['summary']=='검증된 시험 요약'
    assert c.ai.request_count==0


@pytest.mark.parametrize('code,expected',[('WAITING_AUTH','WAITING_AUTH'),('COST_POLICY_UNVERIFIED','COST_POLICY_UNVERIFIED'),('AI_INCOMPLETE','FAILED')])
def test_failed_or_blocked_ai_never_emits_completed_notification(owner,code,expected):
    c,doc,job=summary_job(owner)
    class SyntheticAI:
        def status(self):return {'state':'UNVERIFIED'}
        def generate(self,*args):raise AppError(code,status=409)
    c.maintenance.ai=SyntheticAI()
    assert c.maintenance.run_once()
    events=[e['data'] for e in c.repo.events() if e['kind']=='job.changed' and e['data'].get('job_id')==job['id']]
    assert [(e.get('stage'),e['state']) for e in events]==[('SUMMARY','RUNNING'),('SUMMARY',expected)]
    assert c.repo.get('documents',doc['id'])['summary_kind']!='chatgpt'
    assert c.ai.request_count==0
