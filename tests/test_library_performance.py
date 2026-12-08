"""Query-count regressions are deterministic; elapsed times are reported separately."""
from dropmyinfo.application.calendar import CalendarService


def test_warm_calendar_does_not_query_each_document_cache(owner,monkeypatch):
    c=owner.app_container
    for i in range(20):c.library.capture('text',f'가상 회의 일정 2027-03-12. 항목{i}',idempotency_key=f'calendar-cache-{i}',ai_allowed=False)
    service=CalendarService(c.repo);first=service.month('2027-03')
    original=c.repo.kv_get;calls=[]
    def counted(key,default=None):
        if key.startswith('calendar-index:v1:'):calls.append(key)
        return original(key,default)
    monkeypatch.setattr(c.repo,'kv_get',counted)
    second=service.month('2027-03')
    assert second==first and len(second['items'])==20
    assert len(calls)<=1,'Warm calendar still reads every document cache separately'
    assert c.ai.request_count==0


def test_batch_cache_read_returns_only_requested_existing_keys(owner):
    repo=owner.app_container.repo
    repo.kv_set('check:a',{'x':1});repo.kv_set('check:b',{'x':2})
    assert repo.kv_get_many([])=={}
    assert repo.kv_get_many(['check:a','check:missing','check:a'])=={'check:a':{'x':1}}
