import json
import math

from dropmyinfo.domain.rules import query_terms,classify_topics,representative_topics


def doc(c,text,title,key):
    return c.library.capture('text',text,title,idempotency_key=key,ai_allowed=False)


def vector(score):
    return [score,math.sqrt(1-score*score)]+[0.0]*382


def chunk(c,d,id,text,score,block='b1'):
    return {'id':id,'document_id':d['id'],'revision_id':d['revision_id'],'text':text,
            'block_ids':[block],'locator':{'paragraph_id':block},'model_revision':'quality-test','embedding':vector(score)}


class QueryEmbedding:
    ready=True
    revision='quality-test'
    def encode(self,texts,query=False):return [[1.0]+[0.0]*383 for _ in texts]


def test_request_words_do_not_destroy_subject_words():
    assert '자료구조' in query_terms('자료구조를 찾아줘')
    assert '관련' not in query_terms('요리 관련 자료 찾아줘')


def test_offline_automatic_classification_also_uses_one_primary_topic():
    assert classify_topics('회사 신제품 브랜드 캠페인 제안서')==['브랜딩']


def test_common_category_wins_over_a_leading_detailed_section_label():
    assert representative_topics(['정보 시스템의 구성과 역할','정보 보안과 CIA 목표','취약점·위협과 심층 방어','보안 위험 관리'])==['정보보안']


def test_one_accidental_word_is_not_a_match_for_a_complex_query(owner):
    c=owner.app_container;c.library.embedding.ready=False
    doc(c,'사용자 인증 장치를 설치합니다.','인증 관리','device')
    assert c.library.search('우주선 연료 공급 장치')['total']==0


def test_shared_topic_can_be_searched_without_ai_or_embeddings(owner):
    c=owner.app_container;c.library.embedding.ready=False
    d=doc(c,'옥수수와 치즈를 오븐에 넣는다.','간단한 간식','food')
    t=c.library.create_topic('레시피')
    c.library.assign_topics(d['id'],{'expected_version':d['version'],'topic_ids':[t['id']]})
    result=c.library.search('요리 관련 자료 찾아줘')
    assert [x['id'] for x in result['items']]==[d['id']]
    assert c.ai.request_count==0


def test_semantic_candidates_are_relevant_and_use_the_matching_passage(owner):
    c=owner.app_container;c.library.embedding=QueryEmbedding()
    good=doc(c,'앞부분 안내\n\n옥수수에 치즈를 얹어 굽는다.','간식 기록','good')
    bad=doc(c,'방화벽과 접근 통제','네트워크 설명','bad')
    c.repo.replace_chunks(good['id'],[chunk(c,good,'g0','앞부분 안내',.83),chunk(c,good,'g1','옥수수에 치즈를 얹어 굽는다.',.94,'b2')])
    c.repo.replace_chunks(bad['id'],[chunk(c,bad,'bad','방화벽과 접근 통제',.77)])
    result=c.library.search('식단')
    assert [x['id'] for x in result['items']]==[good['id']]
    assert result['items'][0]['block_id']=='b2'
    assert '옥수수' in result['items'][0]['snippet']


def test_semantic_limit_counts_documents_not_duplicate_chunks(owner):
    c=owner.app_container
    a=doc(c,'첫 자료','가','a');b=doc(c,'두 번째 자료','나','b')
    c.repo.replace_chunks(a['id'],[chunk(c,a,'a'+str(i),'첫 자료',.99-i*.01) for i in range(4)])
    c.repo.replace_chunks(b['id'],[chunk(c,b,'b','두 번째 자료',.94)])
    result=c.repo.vector_search([1.0]+[0.0]*383,{'_model_revision':'quality-test'},limit=2)
    assert [x['id'] for x in result]==[a['id'],b['id']]


def test_auto_analysis_reuses_one_broad_topic_and_preserves_source(owner):
    c=owner.app_container
    d=c.library.capture('text','콘치즈 레시피',idempotency_key='recipe-analysis',ai_allowed=True)
    before=c.library.blobs.path(d['sha256']).read_bytes()
    class AI:
        instructions=''
        def status(self):return {'state':'READY','granted':True,'cost_policy':'VERIFIED_PLAN_ONLY'}
        def generate(self,instructions,*args):
            self.instructions=instructions
            return json.dumps({'summary':'제목만 있으며 조리법은 없습니다.','topics':['콘치즈 레시피']},ensure_ascii=False)
    fake=AI();c.maintenance.ai=fake
    with c.repo.transaction() as tx:c.library.enqueue(tx,'SUMMARY',d)
    assert c.maintenance.run_once()
    result=c.library.document(d['id'])
    names=[c.repo.get('topics',x)['name'] for x in result['topic_ids']]
    assert names==['레시피']
    assert '대표 주제 하나' in fake.instructions
    assert c.library.blobs.path(d['sha256']).read_bytes()==before
    assert c.ai.request_count==0


def test_existing_auto_categories_can_be_consolidated_without_ai_or_manual_changes(owner):
    c=owner.app_container
    a=doc(c,'정보 보안 개념','보안 문서','security')
    b=doc(c,'김치찌개 레시피','김치찌개','recipe')
    manual=doc(c,'내가 지정한 분류','직접 정리','manual')
    old=[c.library.create_topic(name)['id'] for name in ['보안 위험 관리','정보 보안과 CIA 목표','심층 방어']]
    c.repo.update('documents',a['id'],{'topic_ids':old})
    old_recipe=c.library.create_topic('김치찌개 레시피')['id']
    c.repo.update('documents',b['id'],{'topic_ids':[old_recipe]})
    c.library.assign_topics(manual['id'],{'expected_version':manual['version'],'topic_ids':old})
    plan=c.library.regroup_auto_topics()
    assert len(plan['changes'])==2 and not plan['applied']
    assert c.library.document(a['id'])['topic_ids']==old
    changed=c.library.regroup_auto_topics(apply=True)
    assert changed['policy_version']==2 and changed['applied']
    assert len(c.library.document(a['id'])['topic_ids'])==1
    assert c.repo.get('topics',c.library.document(b['id'])['topic_ids'][0])['name']=='레시피'
    assert c.library.document(manual['id'])['topic_ids']==old
    assert not c.library.regroup_auto_topics()['changes']
    assert c.ai.request_count==0


def test_changed_topics_refresh_derived_links_and_preserve_manual_relation(owner):
    c=owner.app_container
    a=doc(c,'첫 기록','첫 문서','left');b=doc(c,'둘째 기록','둘째 문서','right')
    t=c.library.create_topic('공통 주제')['id']
    for d in [a,b]:c.library.assign_topics(d['id'],{'expected_version':d['version'],'topic_ids':[t]})
    for _ in range(20):
        if not c.worker.run_once():break
    assert any(r['kind']=='same_topic' for r in c.repo.list('relations'))
    manual=c.library.manual_relation({'from_id':a['id'],'to_id':b['id'],'reason':'직접 연결'})
    current=c.library.document(a['id'])
    c.library.assign_topics(a['id'],{'expected_version':current['version'],'topic_ids':[]})
    for _ in range(20):
        if not c.worker.run_once():break
    assert not any(r['kind']=='same_topic' for r in c.repo.list('relations'))
    assert c.repo.get('relations',manual['id'])


def test_question_particles_find_the_actual_ssl_explanation_and_return_bold_passage(owner):
    c=owner.app_container;c.library.embedding.ready=False
    d=doc(c,'SSL은 서버와 클라이언트 사이의 통신을 보호하는 보안 프로토콜이다.\n\n레시피와 무관한 연결 설명.','데이터 암호화','ssl-question')
    r=c.library.search('ssl이 뭐야?')
    assert [x['id'] for x in r['items']]==[d['id']]
    assert r['question_intent'] is True
    assert any(p['strong'] and 'SSL은 서버와 클라이언트' in p['text'] for p in r['items'][0]['snippet_parts'])


def test_definition_passage_beats_earlier_incidental_mention(owner):
    c=owner.app_container;c.library.embedding.ready=False
    d=doc(c,'지원 목록: TCP, SSL, IPC.\n\nSSL은 클라이언트와 서버의 데이터를 암호화해 통신을 보호하는 프로토콜이다.','암호화 강의','ssl-definition')
    r=c.library.search('SSL이란?')
    assert r['items'][0]['id']==d['id'] and r['items'][0]['block_id']=='b2'
    assert 'SSL은 클라이언트' in r['items'][0]['snippet']


def test_medium_vector_similarity_does_not_admit_an_unrelated_document(owner):
    c=owner.app_container;c.library.embedding=QueryEmbedding()
    d=doc(c,'톰캣 개발환경 설치','웹 개발','false-semantic')
    c.repo.replace_chunks(d['id'],[chunk(c,d,'false-semantic','톰캣 개발환경 설치',.85)])
    assert c.library.search('우주선 연료 공급 장치')['total']==0


def test_answer_context_keeps_a_matching_passage_beyond_the_first_4000_chars(owner):
    c=owner.app_container
    text='도입 안내. '*900+'\nSSL은 서버와 클라이언트의 보안 연결을 제공한다.'
    d=doc(c,text,'긴 자료','ssl-late')
    c.repo.update('documents',d['id'],{'ai_allowed':True})
    scope=c.library.scope({'document_ids':[d['id']]})
    context=c.library.context(scope,'SSL이 뭐야?')
    assert context and 'SSL은 서버와 클라이언트' in context[0]['text']
    assert len(context[0]['text'])<=4000 and context[0]['revision_id']==d['revision_id']
