from pathlib import Path
import sys,json,tempfile
from io import BytesIO
sys.path.insert(0,str(Path.cwd()/'backend'))
from pptx import Presentation
from pptx.util import Inches
from PIL import Image,ImageDraw
from dropmyinfo.bootstrap.config import Config
from dropmyinfo.bootstrap.api import create_app

out=Path('test-results/long-document-review-2026-12-05')
presentation=Presentation()
image=Image.new('RGB',(1200,200),'white')
ImageDraw.Draw(image).text((40,70),'TLS_SCREENSHOT_ONLY',fill='black',font_size=50)
image_path=out/'image-only-text.png';image.save(image_path)
for n in range(1,61):
    slide=presentation.slides.add_slide(presentation.slide_layouts[6])
    text=f'{n}번째 슬라이드. 네트워크 보안 강의. 접근 통제와 네트워크 방어의 기본 원리를 설명합니다.'
    if n==58:text='58번째 슬라이드. TLS 핸드셰이크, 서버 인증서 검증과 암호화된 통신을 설명합니다.'
    slide.shapes.add_textbox(Inches(.5),Inches(.5),Inches(9),Inches(2)).text=text
    if n==59:slide.shapes.add_picture(str(image_path),Inches(.5),Inches(3),width=Inches(8))
source=out/'network-security-60-slides.pptx';presentation.save(source)
with tempfile.TemporaryDirectory() as tmp:
    cfg=Config(database_url='postgresql+psycopg://postgres:isolated-test-password@127.0.0.1:55432/dropmyinfo_test',data_dir=Path(tmp),secrets_dir=Path(tmp)/'secrets',app_origin='http://testserver',dev=True,bootstrap_secret='isolated-analysis-only',local_secret='isolated-local',internal_secret='isolated-worker',embeddings_enabled=False)
    app=create_app(cfg,testing=True);c=app.state.container
    def no_ai(*a,**kw):raise AssertionError('AI must remain unused')
    c.ai.generate=no_ai
    with source.open('rb') as stream:
        doc=c.library.ingest(stream,source.name,'application/vnd.openxmlformats-officedocument.presentationml.presentation','60-slides-review',ai_allowed=True)
    steps=0
    while c.worker.run_once():
        steps+=1
        assert steps<30
    d=c.library.document(doc['id'])
    assert d['extraction_state']=='READY'
    assert len({b['locator']['slide'] for b in d['blocks']})==60
    assert any(b['locator']['slide']==58 and 'TLS' in b['text'] for b in d['blocks'])
    assert 'TLS_SCREENSHOT_ONLY' not in d['search_text']
    summary_context=c.library.context({'refs':[{'document_id':d['id'],'revision_id':d['revision_id']}]})
    question_context=c.library.context({'refs':[{'document_id':d['id'],'revision_id':d['revision_id']}]},'TLS')
    for n in range(7):c.library.capture('text',f'TLS 관련 별도 참고 자료 {n}. 인증서 검증.',title=f'참고 자료 {n}',idempotency_key=f'ref-{n}',ai_allowed=False)
    c.library.capture('text','DNS와 UDP 전용 설명입니다.',title='다른 주제',idempotency_key='control',ai_allowed=False)
    result=c.library.search('tls',limit=3)
    ids=[];page=result
    while True:
        ids.extend(x['id'] for x in page['items'])
        if page['next_cursor'] is None:break
        page=c.library.search('tls',cursor=page['next_cursor'],limit=3)
    assert result['total']==8 and len(ids)==len(set(ids))==8 and d['id'] in ids
    slide_match=next(x for x in c.library.search('TLS',limit=30)['items'] if x['id']==d['id'])
    assert slide_match['locator']['slide']==58
    result={
      'environment':'disposable dropmyinfo_test DB; local lexical search; embeddings disabled for isolation',
      'slides':60,'extracted_slide_count':60,'extracted_blocks':len(d['blocks']),
      'late_tls_text_extracted':True,'matching_ppt_search_location':slide_match['locator'],
      'exact_tls_matching_documents':8,'all_matching_documents_retrievable_via_pagination':True,
      'summary_context_block_count':len(summary_context),
      'summary_context_slides':[x['locator']['slide'] for x in summary_context],
      'late_tls_in_summary_context':any('TLS' in x['text'] for x in summary_context),
      'late_tls_in_question_context':any('TLS' in x['text'] for x in question_context),
      'image_only_text_extracted':False,
      'initial_rule_based_topics':[t['name'] for t in c.repo.list('topics') if t['id'] in d['topic_ids']],
      'ai_generate_calls':c.ai.request_count,
      'production_data_accessed':False,
      'actual_model_summary_quality':'not tested; AI remains blocked',
    }
    assert result['ai_generate_calls']==0
    (out/'result.json').write_text(json.dumps(result,ensure_ascii=False,indent=2))
    print(json.dumps(result,ensure_ascii=False))
    c.repo.close()
