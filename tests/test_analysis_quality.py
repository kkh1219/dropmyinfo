"""Quality regressions use a fake AI; no subscription calls."""
import json
import pytest
from dropmyinfo.domain.rules import representative_topics, classify_topics

class FakeReady:
    def status(self):return {'state':'READY','granted':True,'cost_policy':'VERIFIED_PLAN_ONLY'}

@pytest.mark.parametrize('title,text',[('웹 프로그래밍의 기초','HTML CSS 자바스크립트 JSP 서블릿'),('자바 웹 개발 환경','JDK와 이클립스를 설치하고 Tomcat 서버에서 JSP를 실행한다.')])
def test_web_source_overrides_a_generic_reused_ai_topic(title,text):
    assert representative_topics(['정보 시스템의 구성과 역할'],title=title,text=text)==['웹 프로그래밍']

def test_new_capture_and_unknown_fields_do_not_collapse_into_one_class(owner):
    c=owner.app_container
    d=c.library.capture('text','HTML CSS JavaScript의 역할을 배웁니다.','웹 프로그래밍 기초',idempotency_key='new-web',ai_allowed=False)
    assert [c.repo.get('topics',x)['name'] for x in d['topic_ids']]==['웹 프로그래밍']
    assert representative_topics(['천문학'],title='항성 진화',text='주계열성과 적색거성')==['천문학']
    assert representative_topics(['웹 개발'])==['웹 프로그래밍']

def test_future_analysis_uses_source_evidence_not_old_topic_anchoring(owner):
    c=owner.app_container
    d=c.library.capture('text','HTML CSS JavaScript로 웹 화면을 구현한다. JSP와 Tomcat도 설명한다.','웹 프로그래밍 기초',idempotency_key='auto-web',ai_allowed=True)
    old=c.library.create_topic('정보 시스템의 구성과 역할')
    c.repo.update('documents',d['id'],{'topic_ids':[old['id']]})
    class AI(FakeReady):
        def generate(self,instructions,context,*args):
            return json.dumps({'summary':'웹 화면과 서버 구현의 기본 개념이다.','topics':['정보 시스템의 구성과 역할']},ensure_ascii=False)
    c.maintenance.ai=AI()
    with c.repo.transaction() as tx:c.library.enqueue(tx,'SUMMARY',c.repo.get('documents',d['id']))
    c.maintenance.run_once()
    current=c.library.document(d['id'])
    assert [c.repo.get('topics',x)['name'] for x in current['topic_ids']]==['웹 프로그래밍']

def test_existing_auto_topics_are_source_checked_but_manual_choices_survive(owner):
    c=owner.app_container
    topic=c.library.create_topic('정보 시스템의 구성과 역할')
    a=c.library.capture('text','HTML CSS JavaScript','웹 프로그래밍 기초',idempotency_key='auto',ai_allowed=False)
    b=c.library.capture('text','HTML CSS JavaScript','웹 프로그래밍 기초',idempotency_key='manual',ai_allowed=False)
    c.repo.update('documents',a['id'],{'topic_ids':[topic['id']]})
    c.library.assign_topics(b['id'],{'expected_version':b['version'],'topic_ids':[topic['id']]})
    plan=c.library.regroup_auto_topics()
    assert plan['policy_version']==2
    assert [x['id'] for x in plan['changes']]==[a['id']]
    assert plan['changes'][0]['after_names']==['웹 프로그래밍']


def test_recipe_summary_excludes_promotion_but_keeps_quantities_branded_ingredients_and_timing(owner):
    c=owner.app_container
    content='낙지볶음 레시피\n재료\n낙지 1마리, 오뚜기 간장 3큰술\n조리 순서\n낙지를 30초 데치고 채소와 1~2분 볶는다. 음식물처리기에 찌꺼기를 넣어 가루로 줄인다.'
    d=c.library.capture('text',content,'낙지볶음 레시피',idempotency_key='recipe-focus',ai_allowed=True)
    before=c.library.blobs.path(d['sha256']).read_bytes()
    class AI(FakeReady):
        instructions=''
        def generate(self,instructions,context,*args):
            self.instructions=instructions
            return json.dumps({'summary':'낙지 1마리와 오뚜기 간장 3큰술을 사용한다. 낙지를 30초 데친 뒤 채소와 1~2분 볶는다. 음식물처리기에 찌꺼기를 넣어 가루로 줄인다.','topics':['레시피']},ensure_ascii=False)
    fake=AI();c.maintenance.ai=fake
    with c.repo.transaction() as tx:c.library.enqueue(tx,'SUMMARY',d)
    c.maintenance.run_once();result=c.library.document(d['id'])
    assert result['analysis']['state']=='READY'
    assert '음식물처리기' not in result['summary']
    assert '간장 3큰술' in result['summary'] and '오뚜기' in result['summary'] and '1~2분' in result['summary']
    assert '협찬' in fake.instructions and '조리 순서' in fake.instructions
    assert result['search_text']==content
    assert c.library.blobs.path(d['sha256']).read_bytes()==before


def test_non_recipe_about_food_waste_processing_is_not_censored(owner):
    c=owner.app_container
    d=c.library.capture('text','음식물처리기는 분쇄 후 가루로 만드는 설비이다.','환경 설비 보고서',idempotency_key='not-recipe',ai_allowed=True)
    class AI(FakeReady):
        def generate(self,*args):return json.dumps({'summary':'음식물처리기는 분쇄 후 가루로 만드는 설비이다.','topics':['환경 기술']},ensure_ascii=False)
    c.maintenance.ai=AI()
    with c.repo.transaction() as tx:c.library.enqueue(tx,'SUMMARY',d)
    c.maintenance.run_once()
    assert '음식물처리기' in c.library.document(d['id'])['summary']


def test_recipe_only_promotion_response_cannot_be_marked_completed(owner):
    c=owner.app_container
    d=c.library.capture('text','재료\n옥수수 치즈\n조리 순서\n굽는다.','콘치즈 레시피',idempotency_key='bad-recipe',ai_allowed=True)
    class AI(FakeReady):
        def generate(self,*args):return json.dumps({'summary':'음식물처리기는 음식물을 가루로 줄여준다.','topics':['레시피']},ensure_ascii=False)
    c.maintenance.ai=AI()
    with c.repo.transaction() as tx:j=c.library.enqueue(tx,'SUMMARY',d)
    c.maintenance.run_once()
    assert c.repo.get('jobs',j['id'])['state']=='FAILED'
    assert c.library.document(d['id'])['summary_kind']!='chatgpt'


@pytest.mark.parametrize('title,text,expected,question',[('웹 프로그래밍 기초','HTML은 구조를, CSS는 스타일을, JavaScript는 상호작용을 담당한다.','웹 프로그래밍','CSS의 역할이 뭐야?'),('콘치즈 레시피','재료\n옥수수 1캔 치즈 100g\n조리 순서\n옥수수와 치즈를 넣고 5분 굽는다.','레시피','콘치즈는 몇 분 굽나?'),('발표 일정','발표는 2027-03-20 오후 2시에 열린다. 장소는 강의실이다.','일정','발표 날짜가 뭐야?')])
def test_new_save_auto_analysis_search_answer_source_flow(owner,title,text,expected,question):
    c=owner.app_container
    class AI(FakeReady):
        def generate(self,instructions,context,query,*args):
            if '한국어 JSON' in instructions:return json.dumps({'summary':text.replace('\n',' '),'topics':[expected]},ensure_ascii=False)
            return '저장한 원문을 확인한 답변입니다. ['+context[0]['id']+']'
    c.maintenance.ai=AI();c.library.ai=c.maintenance.ai
    d=c.library.capture('text',text,title,idempotency_key='pipeline',ai_allowed=True)
    for _ in range(15):
        c.worker.run_once();c.maintenance.run_once()
    result=c.library.document(d['id'])
    assert result['summary_kind']=='chatgpt' and result['analysis']['state']=='READY'
    assert [c.repo.get('topics',x)['name'] for x in result['topic_ids']]==[expected]
    query='CSS' if expected=='웹 프로그래밍' else '콘치즈' if expected=='레시피' else '발표'
    found=c.library.search(query);assert d['id'] in [x['id'] for x in found['items']]
    scope=c.library.scope({'search_token':found['search_token']})
    a=c.library.answer({'question':question,'scope_id':scope['id'],'client_request_id':'pipeline-answer'})
    for _ in range(5):c.maintenance.run_once()
    answer=c.repo.kv_get('answer-result:'+a['id'])
    assert answer['state']=='READY' and answer['citations'][0]['document_id']==d['id']
    assert c.library.document(d['id'])['search_text']==text
    assert c.library.blobs.path(d['sha256']).read_bytes()==text.encode()
    assert c.ai.request_count==0


def test_reviewed_regroup_plan_cannot_overwrite_a_new_manual_choice(owner):
    from dropmyinfo.domain.rules import AppError
    c=owner.app_container;t=c.library.create_topic('정보 시스템의 구성과 역할')
    d=c.library.capture('text','HTML CSS JavaScript','웹 프로그래밍',idempotency_key='plan-conflict',ai_allowed=False)
    c.repo.update('documents',d['id'],{'topic_ids':[t['id']]})
    plan=c.library.regroup_auto_topics()
    c.library.assign_topics(d['id'],{'expected_version':c.library.document(d['id'])['version'],'topic_ids':[t['id']]})
    with pytest.raises(AppError) as e:c.library.regroup_auto_topics(apply=True,expected_plan=plan)
    assert e.value.code=='VERSION_CONFLICT'
    assert c.library.document(d['id'])['manual_topics']


def test_recipe_question_keeps_all_steps_in_a_short_source_block(owner):
    c=owner.app_container
    text='조리 순서\n1. 낙지를 30초 데친다. 2. 채소를 손질한다. 3. 양념을 볶는다. 4. 낙지를 넣고 1~2분 볶는다.'
    d=c.library.capture('text',text,'낙지볶음 레시피',idempotency_key='recipe-answer-context',ai_allowed=True)
    scope=c.library.scope({'document_ids':[d['id']]})
    context=c.library.context(scope,'낙지볶음 조리 순서 알려줘')
    assert any('1~2분' in x['text'] and '30초' in x['text'] for x in context)


def test_recipe_question_does_not_match_other_dishes_just_for_cooking_steps(owner):
    c=owner.app_container;c.library.embedding.ready=False
    for title in ['낙지볶음','미역국','파스타']:
        c.library.capture('text',f'{title}\n재료\n주재료\n조리 순서\n손질하고 익힌다.',title+' 레시피',idempotency_key=title,ai_allowed=False)
    r=c.library.search('낙지볶음 조리 순서 알려줘')
    assert [d['title'] for d in r['items']]==['낙지볶음 레시피']
    assert c.library.search('조리 순서')['total']==3
