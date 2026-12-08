"""Personal schedules and title-scoped years; never infer from today's date."""
import pytest
from dropmyinfo.domain.dates import extract_dates


def document(text,title='개인 메모'):
    return {'id':'personal','revision_id':'r1','title':title,'search_text':text}


@pytest.mark.parametrize('text',[
    '2026년 12월 20일 알바 대타 예정',
    '2026-12-20 아르바이트 근무',
    '2026. 12. 20. 친구와 약속',
])
def test_personal_schedule_words_are_calendar_candidates(text):
    rows=extract_dates(document(text))
    assert [r['date'] for r in rows]==['2026-12-20']


def test_exam_date_can_use_one_explicit_year_in_document_title():
    d=document('기말고사 안내\n작성자: 담당 교수\n\n일시: 12. 10(목) 오후 6시\n장소: 첨부파일 확인','2026년 기계학습 기말고사 공지')
    rows=extract_dates(d)
    assert len(rows)==1 and rows[0]['date']=='2026-12-10'
    assert rows[0]['year_basis']=='document-title'
    assert rows[0]['year_evidence']==d['title']
    assert '12. 10(목) 오후 6시' in rows[0]['quote']
    assert rows[0]['title']=='2026년 기계학습 기말고사 공지'


@pytest.mark.parametrize('text',['일시: 12월 10일 오후 6시','일시: 12/10 오후 6시','일시: 12. 10. 오후 6시'])
def test_title_year_supports_labelled_korean_slash_and_dot_dates(text):
    assert [r['date'] for r in extract_dates(document(text,'2026년 시험 공지'))]==['2026-12-10']


@pytest.mark.parametrize('title',['기계학습 기말고사 공지','2025년·2026년 기계학습 기말고사 공지'])
def test_missing_or_ambiguous_title_year_still_produces_no_candidate(title):
    assert extract_dates(document('일시: 12. 10(목) 오후 6시',title))==[]


def test_title_year_does_not_supply_dates_in_unrelated_body_or_overwrite_full_year():
    assert extract_dates(document('교재 예시 12. 10. 단순 숫자','2026년 시험 공지'))==[]
    assert [r['date'] for r in extract_dates(document('일시: 2027-01-04','2026년 시험 공지'))]==['2027-01-04']
    assert extract_dates(document('일시: 2월 30일','2026년 시험 공지'))==[]


def test_title_scoped_dates_respect_cancellation_and_reschedule():
    title='2026년 시험 공지'
    assert extract_dates(document('일시: 12. 10(목) 취소되었습니다.',title))==[]
    assert [r['date'] for r in extract_dates(document('일시: 12월 10일에서 12월 12일로 변경되었습니다.',title))]==['2026-12-12']


def test_calendar_rebuilds_legacy_empty_index_but_preserves_sources_and_confirmed_entries(owner):
    from dropmyinfo.application.calendar import CalendarService
    c=owner.app_container
    source=c.library.capture('text','2026년 12월 20일 알바 대타 예정',idempotency_key='personal-shift',ai_allowed=False)
    c.repo.kv_set('calendar-index:v1:'+source['id'],{'schema_version':1,'extractor_version':4,'revision_id':source['revision_id'],'document_version':source['version'],'items':[]})
    before=c.library.blobs.path(source['sha256']).read_bytes()
    service=CalendarService(c.repo);view=service.month('2026-12')
    item=next(x for x in view['items'] if x['document_id']==source['id'])
    assert item['date']=='2026-12-20' and item['state']=='candidate'
    service.save({'document_id':source['id'],'candidate_id':item['id'],'expected_version':view['version'],'state':'saved','title':'확인한 대타'})
    state=c.repo.kv_get('calendar-state:v1');service.month('2026-12')
    assert c.repo.kv_get('calendar-state:v1')==state
    assert c.library.blobs.path(source['sha256']).read_bytes()==before
    assert c.ai.request_count==0
