"""Regressions from private-library review; fixtures contain no user content."""
from datetime import datetime, timezone
import pytest
from dropmyinfo.domain.rules import query_terms


@pytest.mark.parametrize('query,term',[('회의','회의'),('강의','강의'),('MVC 패턴이 뭐야?','패턴'),('서블릿과 JSP 차이','서블릿')])
def test_subjects_survive_korean_particle_normalization(query,term):
    assert term in query_terms(query)


def test_sql_injection_question_finds_korean_source_term_and_bold_definition(owner):
    c=owner.app_container;c.library.embedding.ready=False
    good=capture(c,'보안 설명','SQL은 데이터베이스 언어다.\n\nSQL 삽입은 입력값이 SQL로 실행되는 공격이다. 매개변수화로 방어한다.','sql')
    r=c.library.search('SQL 인젝션 방어 방법')
    assert r['items'][0]['id']==good['id'] and '삽입은' in r['items'][0]['snippet']


def capture(c,title,text,key):
    return c.library.capture('text',text,title,idempotency_key=key,ai_allowed=True)


def test_specific_subject_with_category_cannot_admit_other_recipes_even_semantically(owner):
    from test_retrieval_quality import QueryEmbedding,chunk
    c=owner.app_container;c.library.embedding=QueryEmbedding()
    good=capture(c,'크림 파스타 레시피','크림 파스타 재료와 조리 순서.','good')
    bad=capture(c,'볶음 레시피','채소를 볶는 레시피. 파스타와 함께 곁들여도 좋다.','bad')
    c.repo.replace_chunks(bad['id'],[chunk(c,bad,'bad-recipe',bad['search_text'],.95)])
    r=c.library.search('크림 파스타 레시피')
    assert [d['id'] for d in r['items']]==[good['id']]
    assert c.library.search('레시피')['total']==2


def test_relative_schedule_search_uses_korean_calendar_dates_not_lecture_words(owner):
    c=owner.app_container;c.library.embedding.ready=False
    # UTC Monday night is already Tuesday in Korea.
    c.library.clock=lambda:datetime(2026,12,7,23,30,tzinfo=timezone.utc)
    good=capture(c,'발표 기록','팀 발표 일정은 2026-12-09 오후 2시다.','schedule')
    capture(c,'보안 수업','이번 주 주석 처리와 일정 비용에 관해 설명한다.','lecture')
    capture(c,'이전 회의','회의 일정은 2026-12-06이다.','past')
    other=capture(c,'다음 주 모임','모임 일정은 2026-12-15이다.','next')
    assert [d['id'] for d in c.library.search('이번 주 일정')['items']]==[good['id']]
    assert [d['id'] for d in c.library.search('내일 발표')['items']]==[good['id']]
    assert c.library.search('내일 회의')['total']==0
    assert [d['id'] for d in c.library.search('다음 주 일정')['items']]==[other['id']]
    assert c.ai.request_count==0


def test_schedule_search_scope_preserves_confirmed_date_and_exact_source(owner):
    from dropmyinfo.application.calendar import CalendarService
    c=owner.app_container;c.library.embedding.ready=False
    c.library.clock=lambda:datetime(2026,12,8,tzinfo=timezone.utc)
    d=capture(c,'일정 모음','회의 일정은 2026-12-09이다.\n\n회의 일정은 2026-12-21이다.','mixed')
    cal=CalendarService(c.repo);r=cal.month('2026-12')
    e=next(x for x in r['items'] if x['date']=='2026-12-21')
    cal.save({'candidate_id':e['id'],'document_id':d['id'],'state':'saved','date':'2026-12-10','title':'확정 회의','expected_version':r['version']})
    search=c.library.search('이번 주 일정');scope=c.library.scope({'search_token':search['search_token']})
    context=c.library.context(scope,'이번 주 일정')
    assert len(context)==2
    assert any('소유자 확정 일정: 2026-12-10' in b['text'] and '2026-12-21' in b['text'] for b in context)
    assert {x['block_id'] for x in context}=={'b1','b2'}
    assert '2026-12-10' in search['items'][0]['snippet']
    assert c.library.document(d['id'])['search_text']==d['search_text']


def test_per_serving_measurement_is_not_a_conflicting_batch_size():
    from dropmyinfo.domain.content_quality import recipe_servings
    summary='2인분이며 소금 1g을 넣는다.'
    assert recipe_servings(summary,'2인분 기준입니다. 1인분당 소금 1g을 사용합니다.')==(summary,[])


def test_summary_portion_typo_is_corrected_only_when_source_has_one_explicit_count():
    from dropmyinfo.domain.content_quality import recipe_servings
    summary,review=recipe_servings('파스타를 1인분 기준 만든다. 크림 250ml를 5분 졸인다.','양은 2인분 기준입니다. 크림 250ml를 넣는다.')
    assert '2인분 기준' in summary and '1인분' not in summary
    assert '250ml' in summary and '5분' in summary
    assert review[0]['kind']=='serving-count-correction'


def test_recipe_question_context_discloses_source_portion_conflict(owner):
    c=owner.app_container
    d=capture(c,'간식 레시피','1인분\n\n재료\n치즈 100g\n\n조리 순서\n2인분 기준으로 치즈를 5분 굽는다.','answer-portions')
    scope=c.library.scope({'document_ids':[d['id']]});context=c.library.context(scope,'간식 만드는 법')
    assert context and all('분량 확인 필요' in b['text'] for b in context)


def test_dismissed_or_cancelled_events_never_match_relative_schedule_search(owner):
    from dropmyinfo.application.calendar import CalendarService
    c=owner.app_container;c.library.embedding.ready=False
    c.library.clock=lambda:datetime(2026,12,8,tzinfo=timezone.utc)
    d=capture(c,'회의','회의 일정은 2026-12-09이다.\n\n회의 일정은 2026-12-10에 취소되었습니다.','dismiss')
    cal=CalendarService(c.repo);r=cal.month('2026-12');e=r['items'][0]
    cal.save({'candidate_id':e['id'],'document_id':d['id'],'state':'dismissed','expected_version':r['version']})
    assert c.library.search('이번 주 일정')['total']==0


def test_week_crossing_year_boundary_and_changed_calendar_scope(owner):
    from dropmyinfo.application.calendar import CalendarService
    from dropmyinfo.domain.rules import AppError
    c=owner.app_container;c.library.embedding.ready=False
    c.library.clock=lambda:datetime(2026,12,31,tzinfo=timezone.utc)
    d=capture(c,'발표','발표는 2027-01-02에 있다.','new-year')
    r=c.library.search('이번 주 일정');assert r['total']==1
    scope=c.library.scope({'search_token':r['search_token']})
    e=CalendarService(c.repo).month('2027-01')['items'][0]
    CalendarService(c.repo).save({'candidate_id':e['id'],'document_id':d['id'],'state':'dismissed','expected_version':1})
    with pytest.raises(AppError) as err:c.library.context(scope,'이번 주 일정')
    assert err.value.code=='SOURCE_CHANGED'
    with pytest.raises(AppError):c.library.scope({'search_token':r['search_token']})


def test_schedule_source_policy_filters_and_precise_block_are_preserved(owner):
    c=owner.app_container;c.library.embedding.ready=False
    c.library.clock=lambda:datetime(2026,12,8,tzinfo=timezone.utc)
    d=capture(c,'회의 모음','회의는 2026-12-09이다.\n\n회의는 2026-12-21이다.','policy')
    r=c.library.search('이번 주 일정');scope=c.library.scope({'search_token':r['search_token']})
    assert [b['block_id'] for b in c.library.context(scope,'이번 주 일정')]==['b1']
    c.library.patch_document(d['id'],{'expected_version':d['version'],'ai_allowed':False})
    assert c.library.context(scope,'이번 주 일정')==[]
    assert c.library.search('이번 주 일정',{'document_ids':['missing']})['total']==0


def test_recipe_summary_flags_conflicting_serving_counts_without_inventing_a_conversion(owner):
    import json
    c=owner.app_container
    d=capture(c,'크림 파스타 레시피','크림 파스타\n1인분, 60분\n\n재료\n크림 250ml\n\n조리 순서\n양은 2인분 기준입니다. 크림을 넣고 5분 끓인다.','servings')
    class AI:
        def status(self):return {'state':'READY','granted':True,'cost_policy':'VERIFIED_PLAN_ONLY'}
        def generate(self,*args):return json.dumps({'summary':'크림 파스타를 1인분 기준 약 60분에 만든다. 크림 250ml를 넣고 5분 끓인다.','topics':['레시피']},ensure_ascii=False)
    c.maintenance.ai=AI()
    with c.repo.transaction() as tx:c.library.enqueue(tx,'SUMMARY',d)
    c.maintenance.run_once();result=c.library.document(d['id'])
    assert '분량 확인 필요' in result['summary']
    assert '1인분 기준' not in result['summary']
    assert '250ml' in result['summary'] and '5분' in result['summary']
    assert result['analysis']['source_conflicts']
    assert c.library.document(d['id'])['search_text']==d['search_text']
