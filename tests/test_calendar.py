import pytest


def test_calendar_requires_owner(client):
    assert client.get('/api/v1/calendar?month=2026-12').status_code == 401


def capture(owner, text):
    return owner.app_container.library.capture('text', text, idempotency_key=text)


def test_calendar_uses_explicit_dates_with_source_and_no_ai(owner):
    d = capture(owner, '최종 발표 일정은 2026년 12월 21일입니다. 제출 마감은 2026-12-20입니다.')
    r = owner.get('/api/v1/calendar?month=2026-12')
    assert r.status_code == 200
    body = r.json()
    assert {x['date'] for x in body['items']} == {'2026-12-20', '2026-12-21'}
    assert all(x['document_id'] == d['id'] and x['revision_id'] == d['revision_id'] and x['quote'] for x in body['items'])
    assert owner.app_container.ai.request_count == 0


def test_calendar_does_not_invent_years_or_accept_invalid_dates(owner):
    capture(owner, '행사 12월 9일. 회의 2026-02-30. 단순 데이터 2026-12-01.')
    assert owner.get('/api/v1/calendar?month=2026-12').json()['items'] == []


@pytest.mark.parametrize('month', ['2026-13', '2026-2', 'nonsense'])
def test_calendar_rejects_invalid_month(owner, month):
    assert owner.get('/api/v1/calendar', params={'month': month}).status_code == 422


def test_calendar_confirm_is_versioned_and_preserves_original(owner):
    d = capture(owner, '회의 일정 2026-12-18')
    before = owner.app_container.library.blobs.path(d['sha256']).read_bytes()
    view = owner.get('/api/v1/calendar?month=2026-12').json()
    item = view['items'][0]
    payload = {'document_id': d['id'], 'candidate_id': item['id'], 'state': 'saved', 'date': '2026-12-19', 'title': '확인한 회의', 'expected_version': view['version']}
    r = owner.post('/api/v1/calendar/entries', json=payload)
    assert r.status_code == 200
    saved = owner.get('/api/v1/calendar?month=2026-12').json()
    assert len(saved['items']) == 1
    assert saved['items'][0]['state'] == 'saved' and saved['items'][0]['date'] == '2026-12-19'
    assert owner.post('/api/v1/calendar/entries', json=payload).status_code == 409
    assert owner.app_container.library.blobs.path(d['sha256']).read_bytes() == before


def test_calendar_dismiss_hides_only_candidate(owner):
    d = capture(owner, '세미나 일정 2026.12.09')
    view = owner.get('/api/v1/calendar?month=2026-12').json()
    r = owner.post('/api/v1/calendar/entries', json={'document_id': d['id'], 'candidate_id': view['items'][0]['id'], 'state': 'dismissed', 'expected_version': view['version']})
    assert r.status_code == 200
    assert owner.get('/api/v1/calendar?month=2026-12').json()['items'] == []
    assert owner.app_container.library.document(d['id'])['id'] == d['id']
    hidden = owner.get('/api/v1/calendar?month=2026-12&include_hidden=true').json()
    assert hidden['items'][0]['state'] == 'dismissed'
    assert owner.post('/api/v1/calendar/entries', json={'document_id': d['id'], 'candidate_id': hidden['items'][0]['id'], 'state': 'saved', 'expected_version':hidden['version']}).status_code == 200
    assert owner.get('/api/v1/calendar?month=2026-12').json()['items'][0]['state'] == 'saved'


def test_trashed_source_does_not_generate_calendar_candidate(owner):
    d = capture(owner, '발표 일정 2026-12-10')
    owner.app_container.library.trash(d['id'], d['version'])
    assert owner.get('/api/v1/calendar?month=2026-12').json()['items'] == []


def test_navigation_tree_contains_real_group_and_format_without_body(owner):
    capture(owner, '학교 과제 메모')
    r = owner.get('/api/v1/navigation/tree')
    assert r.status_code == 200
    body = r.json()
    assert body['total'] == 1
    assert any(g['name'] == '학교' and g['types'][0]['file_type'] == 'TXT' for g in body['groups'])
    assert '학교 과제 메모' not in r.text


def test_confirmed_calendar_survives_full_backup_and_restore(owner):
    from dropmyinfo.application.calendar import CalendarService
    d = capture(owner, '회의 일정 2026-12-18')
    view = owner.get('/api/v1/calendar?month=2026-12').json()
    assert owner.post('/api/v1/calendar/entries', json={'document_id': d['id'], 'candidate_id': view['items'][0]['id'], 'state':'saved', 'title':'내가 확인한 회의', 'date':'2026-12-19', 'expected_version':view['version']}).status_code == 200
    c = owner.app_container
    backup = c.backups.create()
    c.backups.build(backup['id'])
    _, snapshot = c.backups.validate(c.backups.root / (backup['id'] + '.zip'))
    saved = {row['id']:row['value'] for row in snapshot['settings_and_operations']}
    assert saved['calendar-state:v1']['items'][view['items'][0]['id']]['title'] == '내가 확인한 회의'
    assert not any(key.startswith('calendar-index:') for key in saved)
    c.repo.activate_snapshot(snapshot)
    restored = CalendarService(c.repo).month('2026-12')['items']
    assert len(restored) == 1 and restored[0]['state'] == 'saved'
    assert restored[0]['date'] == '2026-12-19' and restored[0]['title'] == '내가 확인한 회의'


@pytest.mark.parametrize('text',[
    '회의 일정 2027년 3월 13일은 취소되었습니다.',
    '취소된 회의 일정은 2027-03-13입니다.',
    '발표 2027-03-13 취소.',
    '세미나 일정 2027-03-13은 무산됐습니다.',
])
def test_explicitly_cancelled_event_is_not_a_calendar_candidate(text):
    from dropmyinfo.domain.dates import extract_dates
    d={'id':'cancel-test','revision_id':'rev-1','title':'일정','search_text':text}
    assert extract_dates(d)==[]


@pytest.mark.parametrize('text',[
    '회의 일정 2027-03-13은 취소하지 않고 진행합니다.',
    '회의 일정 2027-03-13은 취소되지 않았습니다.',
    '행사 2027-03-13은 취소될 수 있습니다.',
    '행사 2027-03-13 취소 여부를 확인하세요.',
    '회의 일정 2027-03-13, 취소 신청 기한은 별도 안내합니다.',
])
def test_mention_of_cancellation_is_not_a_confirmed_cancellation(text):
    from dropmyinfo.domain.dates import extract_dates
    d={'id':'keep-test','revision_id':'rev-1','title':'일정','search_text':text}
    assert len(extract_dates(d))==1


def test_cancelled_clause_does_not_hide_another_event():
    from dropmyinfo.domain.dates import extract_dates
    d={'id':'mixed-test','revision_id':'rev-1','title':'일정','search_text':'회의 2027-03-13은 취소되었습니다, 발표 2027-03-14는 진행합니다.'}
    assert [x['date'] for x in extract_dates(d)]==['2027-03-14']


def test_calendar_rebuilds_old_extractor_cache_without_modifying_saved_entries(owner):
    from dropmyinfo.application.calendar import CalendarService
    d=capture(owner,'회의 일정 2027-03-13은 취소되었습니다.')
    c=owner.app_container;service=CalendarService(c.repo)
    old={'id':'old-cancel','date':'2027-03-13','title':'과거 후보','document_id':d['id'],'revision_id':d['revision_id'],'document_title':d['title'],'block_id':'b1','locator':{},'quote':d['search_text'],'state':'candidate'}
    c.repo.kv_set('calendar-index:v1:'+d['id'],{'schema_version':1,'revision_id':d['revision_id'],'document_version':d['version'],'items':[old]})
    state={'schema_version':1,'version':2,'items':{'saved-manual':{**old,'id':'saved-manual','title':'직접 저장한 일정','state':'saved'}}}
    c.repo.kv_set('calendar-state:v1',state)
    result=service.month('2027-03')
    assert [x['id'] for x in result['items']]==['saved-manual']
    assert c.repo.kv_get('calendar-state:v1')==state
    assert c.repo.get('documents',d['id'])['search_text']==d['search_text']
