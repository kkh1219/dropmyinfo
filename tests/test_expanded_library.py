"""Regressions from an expanded library; synthetic sources, no real AI."""
from datetime import datetime, timezone
import pytest
from dropmyinfo.domain.rules import query_concepts, query_terms
from dropmyinfo.domain.retrieval import document_excerpt, passage_score
from dropmyinfo.domain.dates import extract_dates
from dropmyinfo.domain import content_quality


def test_versions_and_round_trip_tokens_do_not_become_unrelated_digits():
    groups = query_concepts('TLS 1.3 0 RTT')
    assert ['1.3'] in groups and not any(g in [['1'], ['3'], ['0']] for g in groups)
    assert any('0-rtt' in g for g in groups)


def test_version_query_excludes_digit_only_and_wrong_rtt_matches(owner):
    c = owner.app_container
    c.library.embedding.ready = False
    good = c.library.capture('text', 'TLS 1.3은 세션 재개에 0-RTT를 지원한다.', '전송 보안', idempotency_key='version-good', ai_allowed=False)
    c.library.capture('text', '단계 1과 3, 개수 0에 대해 설명한다.', '숫자 예제', idempotency_key='version-numbers', ai_allowed=False)
    c.library.capture('text', 'TLS 1.3 연결은 1-RTT로 설정한다.', '다른 왕복 조건', idempotency_key='version-other', ai_allowed=False)
    assert [d['id'] for d in c.library.search('TLS 1.3 0 RTT')['items']] == [good['id']]


def test_short_english_identifier_is_not_a_substring_of_another_word():
    assert passage_score('Database schema baseline', ['as']) == 0
    assert passage_score('인증 서버 AS가 티켓을 발급한다.', ['as']) > 0


def test_named_technology_is_required_in_a_mixed_language_comparison(owner):
    c=owner.app_container
    c.library.embedding.ready=False
    good=c.library.capture('text','OAuth의 인증과 인가를 비교한다. OAuth는 인가를 위한 프로토콜이다.','인가 프로토콜',idempotency_key='named-good',ai_allowed=False)
    c.library.capture('text','인증 실패와 비인가된 로그인을 감사한다.','데이터베이스 감사',idempotency_key='named-other',ai_allowed=False)
    assert [d['id'] for d in c.library.search('OAuth 인증 인가 차이')['items']]==[good['id']]


def test_english_relationship_names_do_not_match_code_keyword_suffixes(owner):
    c=owner.app_container
    c.library.embedding.ready=False
    good=c.library.capture('text','UML include 관계는 공통 기능 호출이고 extend 관계는 선택 기능이다.','유스케이스',idempotency_key='relation-good',ai_allowed=False)
    c.library.capture('text','UML 클래스 코드: class Child extends Parent {}','클래스 설계',idempotency_key='relation-other',ai_allowed=False)
    assert [d['id'] for d in c.library.search('UML include extend 차이')['items']]==[good['id']]


def test_specific_relationship_beats_repeated_general_subject():
    blocks = [{'id': f'intro-{i}', 'text': 'UML은 객체지향 모델링의 표준 언어이다.', 'locator': {'page': i+1}} for i in range(8)]
    blocks += [{'id': 'include', 'text': 'include 관계는 여러 유스케이스의 공통 필수 기능을 분리해 호출한다.', 'locator': {'page': 9}},
               {'id': 'extend', 'text': 'extend 관계는 특정 조건에서 추가 실행되는 선택 동작이다.', 'locator': {'page': 10}}]
    result, block = document_excerpt(blocks, query_terms('UML include extend 차이'))
    assert block['id'] in {'include', 'extend'} and result['parts'][0]['strong']


def test_definition_beats_a_learning_objective_that_repeats_all_terms():
    blocks = [{'id': 'goal', 'text': '학습목표: 응집도와 결합도의 차이를 설명할 수 있다.', 'locator': {'page': 1}},
              {'id': 'content', 'text': '응집도는 모듈 내부의 관련성이고, 결합도는 모듈 사이 의존 정도이다.', 'locator': {'page': 2}}]
    result, block = document_excerpt(blocks, query_terms('응집도와 결합도 차이'))
    assert block['id'] == 'content'


@pytest.mark.parametrize('title,text', [
    ('컴퓨터보안 기말고사 공지', '- 일시: 2027년 3월 12일 09:00-09:50\n- 장소: 강의실 301호'),
    ('사진으로 저장한 안내', '[기말고사 안내]\n- 일시: 2027년 3월 12일 09:00-09:50\n- 장소: 강의실 301호'),
])
def test_notice_header_supplies_context_to_explicit_datetime_line(title, text):
    doc = {'id': 'notice', 'revision_id': 'r1', 'title': title, 'blocks': [{'id': 'image', 'text': text, 'locator': {'kind': 'image'}}]}
    items = extract_dates(doc)
    assert len(items) == 1 and items[0]['date'] == '2027-03-12'
    assert '고사' in items[0]['title'] and items[0]['block_id'] == 'image'
    assert items[0]['state'] == 'candidate' and items[0]['context_kind'] == 'notice-header'


@pytest.mark.parametrize('title,text', [
    ('기말고사 공지', '- 일시: 3월 12일 09:00'),
    ('UML 강의', '2027-03-12\n수업 자료의 예제'),
    ('기말고사 취소 안내', '- 일시: 2027년 3월 12일 09:00'),
    ('일반 메모', '일시: 2027년 3월 12일 09:00'),
])
def test_notice_context_does_not_invent_year_or_intent_or_cancelled_event(title, text):
    assert extract_dates({'id': 'n', 'revision_id': 'r', 'title': title, 'search_text': text}) == []


def test_exam_alias_and_relative_calendar_find_an_unconfirmed_notice(owner):
    c = owner.app_container
    c.library.embedding.ready = False
    c.library.clock = lambda: datetime(2027, 3, 11, 9, tzinfo=timezone.utc)
    d = c.library.capture('text', '[기말고사 안내]\n- 일시: 2027년 3월 12일 09:00-09:50', '보안 과목 기말고사 공지', idempotency_key='exam', ai_allowed=False)
    assert [x['id'] for x in c.library.search('기말고사 일정')['items']] == [d['id']]
    r = c.library.search('내일 시험 일정')
    assert r['mode'] == 'calendar' and [x['id'] for x in r['items']] == [d['id']]
    assert '원문 후보' in r['items'][0]['snippet'] and c.ai.request_count == 0
    assert [x['id'] for x in c.library.search('내일 보안 과목 시험 일정')['items']] == [d['id']]


def test_notice_summary_keeps_source_date_place_and_exam_conditions():
    title = '보안 과목 기말고사 내용'
    text = '[기말고사 안내]\n- 일시: 2027년 3월 12일 09:00-09:50\n- 장소: 강의실 301호\n* 오픈북 아니예요.\n준비 내용은 접근 제어와 감사이다.'
    summary = '접근 제어와 감사의 시험 범위를 정리한다.'
    result, fields = content_quality.notice_summary(summary, title, text)
    assert all(term in result for term in ['2027년 3월 12일', '09:00-09:50', '301호', '오픈북 아니예요.', summary])
    assert fields and content_quality.notice_summary(result, title, text)[0] == result
    assert content_quality.notice_summary('일반 요약', '접근 제어 강의', text)[0] == '일반 요약'


def test_automatic_new_notice_analysis_preserves_the_source_facts(owner):
    import json
    c=owner.app_container
    text='[기말고사 안내]\n- 일시: 2027년 3월 12일 09:00-09:50\n- 장소: 강의실 301호\n* 오픈북 아니예요.\n준비 범위는 접근 제어와 감사이다.'
    d=c.library.capture('text',text,'보안 과목 기말고사 공지',idempotency_key='notice-summary',ai_allowed=True)
    class AI:
        def status(self):return {'state':'READY','granted':True,'cost_policy':'VERIFIED_PLAN_ONLY'}
        def generate(self,*args):return json.dumps({'summary':'접근 제어와 감사의 핵심 범위를 다룬다.','topics':['학교']},ensure_ascii=False)
    c.maintenance.ai=AI()
    for _ in range(15):
        c.worker.run_once();c.maintenance.run_once()
    current=c.library.document(d['id'])
    assert '2027년 3월 12일' in current['summary'] and '301호' in current['summary'] and '오픈북 아니예요.' in current['summary']
    assert current['search_text']==text and c.library.blobs.path(d['sha256']).read_bytes()==text.encode()
    assert c.ai.request_count==0
