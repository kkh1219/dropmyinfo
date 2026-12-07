"""Synthetic pages only; collector transport and DNS are deterministic."""
import json
import pytest
from dropmyinfo.adapters import parsers


@pytest.fixture
def collect(monkeypatch):
    monkeypatch.setattr(parsers.socket,'getaddrinfo',lambda *a,**k:[(2,1,6,'',('93.184.216.34',443))])
    def fetch(html,mime='text/html; charset=utf-8'):
        class Response:
            status=200
            def getheader(self,key,default=None):return mime if key=='Content-Type' else default
            def read(self,limit):return html.encode()[:limit]
        class Connection:
            def __init__(self,*a,**kw):pass
            def request(self,*a,**kw):pass
            def getresponse(self):return Response()
            def close(self):pass
        monkeypatch.setattr(parsers.http.client,'HTTPSConnection',Connection)
        return parsers.PublicUrlCollector().fetch('https://example.org/recipe')
    return fetch


def test_recipe_keeps_all_ingredients_and_steps_without_reviews_or_recommendations(collect):
    recipe={'@context':'https://schema.org','@type':'Recipe','name':'시험 파스타 레시피',
            'description':'간단한 크림 파스타','recipeIngredient':['파스타 100g','크림 200ml'],
            'recipeInstructions':[{'@type':'HowToSection','name':'준비','itemListElement':[{'@type':'HowToStep','text':'면을 삶는다.'}]},{'@type':'HowToStep','text':'크림을 넣고 섞는다.'}],
            'review':[{'reviewBody':'댓글오염키워드'}]}
    page=collect('<title>레시피 사이트</title><script type="application/ld+json">'+json.dumps({'@graph':[recipe]},ensure_ascii=False)+'</script><main><p>추천상품오염키워드</p><section id="comments">댓글오염키워드</section></main>')
    assert page['title']=='시험 파스타 레시피'
    for text in ['파스타 100g','크림 200ml','면을 삶는다.','크림을 넣고 섞는다.']:assert text in page['text']
    for text in ['댓글오염키워드','추천상품오염키워드']:assert text not in page['text'] and text not in page['snapshot'].decode()


def test_article_preserves_heading_and_body_but_removes_nested_page_chrome(collect):
    page=collect('''<title>글 제목</title><nav>메뉴오염</nav><main><article><header><h1>본문 제목</h1></header><p>첫 본문입니다.</p><p>마지막 결론입니다.</p><section id="comments"><p>댓글오염</p></section><div class="related-posts">추천글오염</div><aside>광고오염</aside></article></main>''')
    assert all(x in page['text'] for x in ['본문 제목','첫 본문입니다.','마지막 결론입니다.'])
    assert all(x not in page['text'] for x in ['메뉴오염','댓글오염','추천글오염','광고오염'])


@pytest.mark.parametrize('data',['{bad json}',json.dumps({'@type':'Recipe','name':'불완전 레시피'})])
def test_invalid_or_incomplete_recipe_metadata_falls_back_to_visible_article(collect,data):
    page=collect('<script type="application/ld+json">'+data+'</script><article><h1>실제 글</h1><p>재료와 조리법 본문입니다.</p><div class="comment-list">댓글오염</div></article>')
    assert '재료와 조리법 본문입니다.' in page['text'] and '댓글오염' not in page['text']


def test_plain_text_is_not_parsed_as_html(collect):
    assert collect('조건: 2 < 3\n문자열 <article> 보존',mime='text/plain')['text']=='조건: 2 < 3\n문자열 <article> 보존'


def test_visible_body_field_beats_unrelated_article_candidates(collect):
    page=collect('<main><article><p>다른 글 추천입니다.</p></article><div itemprop="articleBody"><h2>원하는 본문</h2><p>긴 내용의 핵심입니다.</p></div><div id="reviews">후기오염</div></main>')
    assert '원하는 본문' in page['text'] and '다른 글 추천입니다.' not in page['text'] and '후기오염' not in page['text']


def test_explicit_url_refresh_preserves_original_notes_history_and_skips_extra_ai(owner):
    c=owner.app_container
    d=c.library.capture('url','https://example.org/recipe',idempotency_key='old-url',ai_allowed=True)
    c.repo.update('documents',d['id'],{'search_text':'본문과 댓글오염','blocks':[{'id':'b1','text':'본문과 댓글오염','kind':'paragraph','locator':{'kind':'paragraph','paragraph_id':'b1'}}],'summary':'이전 요약','summary_kind':'chatgpt'})
    old=c.library.document(d['id']);original=c.library.blobs.path(d['sha256']).read_bytes()
    note=c.library.save_annotation({'title':'내 메모','content':'원본과 별개 메모','idempotency_key':'url-note','document_id':d['id']})
    new=c.library.refresh_url_extraction(d['id'],{'title':'시험 레시피','text':'레시피 재료\n\n조리 순서','extractor_version':2,'extraction_method':'recipe'},old['version'])
    assert new['revision_id']!=old['revision_id'] and new['sha256']==old['sha256']
    assert c.library.blobs.path(new['sha256']).read_bytes()==original
    assert c.library.annotation(note['id'])['content']=='원본과 별개 메모'
    assert new['title']=='시험 레시피' and '댓글오염' not in new['search_text']
    assert new['summary_kind']=='excerpt' and new['ai_allowed']
    history=c.repo.kv_get('url-extraction-history:v1:'+old['revision_id'])
    assert history['summary']=='이전 요약' and history['search_text']=='본문과 댓글오염'
    assert c.repo.get('revisions',old['revision_id'])
    # No network or inference. The INDEX payload explicitly suppresses automatic analysis.
    for _ in range(8):
        if not c.worker.run_once():break
    assert not any(j['stage']=='SUMMARY' and j['revision_id']==new['revision_id'] for j in c.repo.list('jobs'))
    assert c.ai.request_count==0


def test_url_refresh_preserves_custom_title_and_manual_topics_and_rejects_stale_version(owner):
    c=owner.app_container
    d=c.library.capture('url','https://example.org/recipe','나의 저녁 메뉴',idempotency_key='named-url',ai_allowed=False)
    t=c.library.create_topic('내 분류')
    d=c.library.assign_topics(d['id'],{'expected_version':d['version'],'topic_ids':[t['id']]})
    page={'title':'사이트 제목','text':'재료와 본문'}
    from dropmyinfo.domain.rules import AppError
    with pytest.raises(AppError) as error:c.library.refresh_url_extraction(d['id'],page,d['version']-1)
    assert error.value.code=='VERSION_CONFLICT'
    new=c.library.refresh_url_extraction(d['id'],page,d['version'])
    assert new['title']=='나의 저녁 메뉴' and new['topic_ids']==[t['id']]


def test_first_url_save_uses_page_title_and_snapshot_and_stale_fetch_cannot_overwrite_new_revision(owner,collect):
    c=owner.app_container
    d=c.library.capture('url','https://example.org/recipe',idempotency_key='first-url-body',ai_allowed=False)
    page=collect('<title>새 페이지 제목</title><article><h1>본문</h1><p>저장할 본문</p><div id="comments">댓글오염</div></article>')
    class Collector:
        calls=0
        def fetch(self,url):self.calls+=1;return page
    c.maintenance.collector=Collector()
    assert c.maintenance.run_once()
    saved=c.library.document(d['id'])
    assert saved['title']=='새 페이지 제목' and '댓글오염' not in saved['search_text']
    assert c.artifacts.folder(saved['revision_id']).joinpath('snapshot.html').is_file()
    job=next(j for j in c.repo.list('jobs') if j['document_id']==d['id'] and j['stage']=='URL_FETCH')
    updated=c.library.refresh_url_extraction(d['id'],page,saved['version'])
    from dropmyinfo.domain.rules import AppError
    with pytest.raises(AppError) as error:c.maintenance._url(job)
    assert error.value.code=='STALE_JOB' and c.maintenance.collector.calls==1
    assert c.library.document(d['id'])['revision_id']==updated['revision_id']


def test_url_extraction_history_and_policy_metadata_are_in_full_backups(owner):
    c=owner.app_container
    d=c.library.capture('url','https://example.org/recipe',idempotency_key='backup-url',ai_allowed=False)
    c.repo.update('documents',d['id'],{'search_text':'이전 본문','summary':'이전 요약'})
    d=c.library.document(d['id'])
    new=c.library.refresh_url_extraction(d['id'],{'title':'새 글','text':'정리된 본문','extraction_method':'article','extractor_version':2},d['version'])
    backup=c.backups.create();c.backups.build(backup['id'])
    _,snapshot=c.backups.validate(c.backups.root/(backup['id']+'.zip'))
    kv={x['id']:x['value'] for x in snapshot['settings_and_operations']}
    assert kv['url-extraction-history:v1:'+d['revision_id']]['summary']=='이전 요약'
    assert kv['url-extractor:v1:'+new['revision_id']]['extractor_version']==2


def test_permanent_purge_removes_own_url_history_and_metadata_without_touching_other_records(owner):
    c=owner.app_container
    d=c.library.capture('url','https://example.org/recipe',idempotency_key='purge-url',ai_allowed=False)
    new=c.library.refresh_url_extraction(d['id'],{'title':'새 글','text':'정리된 본문'},d['version'])
    c.repo.kv_set('url-extractor:v1:other',{'extractor_version':2})
    trash=c.library.trash(d['id'],new['version']);c.library.purge(d['id'],trash['version'])
    for _ in range(8):
        c.maintenance.run_once();c.worker.run_once()
    assert not c.repo.get('documents',d['id'])
    assert c.repo.kv_get('url-extraction-history:v1:'+d['revision_id']) is None
    assert c.repo.kv_get('url-extractor:v1:'+new['revision_id']) is None
    assert c.repo.kv_get('url-extractor:v1:other')=={'extractor_version':2}
