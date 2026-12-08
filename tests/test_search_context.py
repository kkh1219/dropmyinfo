"""Synthetic source-context tests, no subscription requests."""
import pytest


def add(c,text,title,key):return c.library.capture('text',text,title,idempotency_key=key,ai_allowed=True)


def test_far_apart_words_are_not_a_combined_topic_match(owner):
    c=owner.app_container;c.library.embedding.ready=False
    good=add(c,'웹 프로그래밍은 HTML과 CSS로 화면을 만드는 과정이다.','웹 수업','good')
    bad=add(c,'메모리의 다중 프로그래밍 환경.\n\n'+'별개의 메모리 설명. '*160+'\n\n웹 환경의 데이터베이스 포트.','환경 보안','far')
    r=c.library.search('웹 프로그래밍')
    assert [x['id'] for x in r['items']]==[good['id']]


def test_nearby_paragraphs_and_exact_topic_names_still_match(owner):
    c=owner.app_container;c.library.embedding.ready=False
    near=add(c,'브랜드 전략을 설명한다.\n\n매출을 비교한다.','운영 기록','near')
    assert c.library.search('브랜드 매출')['items'][0]['id']==near['id']
    topic=c.library.create_topic('웹 프로그래밍');d=add(c,'별도의 원문 내용','수업','topic')
    c.library.assign_topics(d['id'],{'expected_version':d['version'],'topic_ids':[topic['id']]})
    assert d['id'] in [x['id'] for x in c.library.search('웹 프로그래밍')['items']]


def css(c):
    web=add(c,'CSS는 웹 문서의 디자인 요소와 글씨 색상, HTML 스타일을 지정한다.','웹 수업','web')
    db=add(c,'Cluster Synchronization Service (CSS)는 클러스터 노드들의 구성을 관리한다.','데이터베이스 관리','db')
    return web,db


def test_css_ambiguity_requires_a_source_context_and_limits_answer_blocks(owner):
    from dropmyinfo.domain.rules import AppError
    c=owner.app_container;c.library.embedding.ready=False;web,db=css(c)
    r=c.library.search('CSS는 뭐야?')
    assert len(r['interpretations'])==2
    with pytest.raises(AppError) as e:c.library.scope({'search_token':r['search_token']})
    assert e.value.code=='MEANING_REQUIRED'
    sense=next(x for x in r['interpretations'] if web['id'] in x['document_ids'])
    scope=c.library.scope({'search_token':r['search_token'],'interpretation_id':sense['id']})
    context=c.library.context(scope,'CSS는 뭐야?')
    assert {x['document_id'] for x in context}=={web['id']}
    assert c.ai.request_count==0


def test_selected_context_rechecks_permission_and_unknown_selection_is_rejected(owner):
    from dropmyinfo.domain.rules import AppError
    c=owner.app_container;web,db=css(c);r=c.library.search('CSS는 뭐야?')
    with pytest.raises(AppError):c.library.scope({'search_token':r['search_token'],'interpretation_id':'forged'})
    sense=next(x for x in r['interpretations'] if web['id'] in x['document_ids'])
    scope=c.library.scope({'search_token':r['search_token'],'interpretation_id':sense['id']})
    c.library.patch_document(web['id'],{'expected_version':web['version'],'ai_allowed':False})
    assert not c.library.context(scope,'CSS는 뭐야?')


def test_insufficient_evidence_is_an_explicit_safe_result_not_a_fabricated_answer(owner):
    c=owner.app_container;d=add(c,'CSS는 웹 디자인에 쓰인다.','웹 수업','source')
    class AI:
        def status(self):return {'state':'READY','granted':True,'cost_policy':'VERIFIED_PLAN_ONLY'}
        def generate(self,*args):return '[[INSUFFICIENT_EVIDENCE]] 근거 없는 추측이나 금액 999원을 넣어서는 안 된다.'
    c.library.ai=c.maintenance.ai=AI()
    scope=c.library.scope({'document_ids':[d['id']]})
    a=c.library.answer({'question':'저장하지 않은 계정의 가입 날짜는?','scope_id':scope['id'],'client_request_id':'insufficient'})
    c.maintenance.run_once();r=c.repo.kv_get('answer-result:'+a['id'])
    assert r['state']=='READY' and r['evidence_status']=='insufficient'
    assert '999' not in r['text'] and r['citations']==[]


def test_one_syllable_subject_words_survive_question_particles():
    from dropmyinfo.domain.rules import query_terms
    assert '웹' in query_terms('웹 프로그래밍')
    assert query_terms('웹을 설명해줘')==['웹']
    assert 'c' in query_terms('C는 뭐야?')


def test_manual_whole_library_scope_cannot_bypass_an_ambiguous_question(owner):
    from dropmyinfo.domain.rules import AppError
    c=owner.app_container;web,db=css(c)
    scope=c.library.scope({'document_ids':[web['id'],db['id']]})
    with pytest.raises(AppError) as e:c.library.answer({'question':'CSS는 뭐야?','scope_id':scope['id'],'client_request_id':'manual-ambiguous'})
    assert e.value.code=='MEANING_REQUIRED' and c.ai.request_count==0


def test_minor_expansion_spelling_variants_do_not_create_a_false_meaning_choice(owner):
    c=owner.app_container;c.library.embedding.ready=False
    add(c,'SSL(Security Socket Layer)은 TCP/IP 보안 연결 프로토콜이다.','암호화','ssl-a')
    add(c,'TCPS uses SSL (Secure Sockets Layer) for secure connections.','연결 보안','ssl-b')
    r=c.library.search('SSL이 뭐야?')
    assert not r['interpretations']
    assert c.library.scope({'search_token':r['search_token']})['eligible_count']==2


def test_only_real_acronym_expansions_not_arbitrary_parentheses_create_choices():
    from dropmyinfo.domain.retrieval import interpretations
    def record(id,text):return {'id':id,'revision_id':'r','ai_allowed':True,'blocks':[{'id':'b1','text':text}]}
    assert not interpretations('API는 뭐야?',[record('a','API (contact support)'),record('b','API (details omitted)')])


def test_distinct_explicit_expansions_can_be_grouped_without_a_fixed_glossary():
    from dropmyinfo.domain.retrieval import interpretations
    docs=[{'id':'a','revision_id':'r','ai_allowed':True,'blocks':[{'id':'b1','text':'API (Application Programming Interface)'}]},{'id':'b','revision_id':'r','ai_allowed':True,'blocks':[{'id':'b1','text':'API (American Petroleum Institute)'}]}]
    assert len(interpretations('API는 뭐야?',docs))==2
