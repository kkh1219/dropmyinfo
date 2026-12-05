"""Isolated disposable DB; synthetic AI only. Never run on production DB."""
from pathlib import Path
import sys,json
sys.path.insert(0,str(Path.cwd()/'backend'))
from pptx import Presentation
from pptx.util import Inches
from dropmyinfo.bootstrap.config import Config
from dropmyinfo.bootstrap.api import create_app
from dropmyinfo.adapters.parsers import DocumentParser
import uvicorn
root=Path.cwd();data=root/'.runtime/long-summary-preview'
cfg=Config(database_url='postgresql+psycopg://postgres:isolated-test-password@127.0.0.1:55432/dropmyinfo_test',data_dir=data,secrets_dir=data/'secrets',app_origin='http://127.0.0.1:8766',dev=True,bootstrap_secret='isolated-preview-bootstrap',local_secret='isolated-local',internal_secret='isolated-worker',embeddings_enabled=False)
app=create_app(cfg,testing=True);c=app.state.container
c.auth.setup('preview-only-password','preview-only-password','isolated-preview-bootstrap')
file=data/'80-slide-course.pptx';deck=Presentation()
for i in range(1,81):
    slide=deck.slides.add_slide(deck.slide_layouts[6])
    slide.shapes.add_textbox(Inches(1),Inches(1),Inches(7),Inches(2)).text=f'{i}번 슬라이드. 네트워크 보안 수업 내용입니다. '+('인증과 암호화 통신의 의미를 설명합니다. '*20)+('TLS 인증서 검증의 결론입니다.' if i==80 else '')
deck.save(file);parsed=DocumentParser().extract(file,'PPTX')
with file.open('rb') as f:d=c.library.ingest(f,file.name,'application/octet-stream','stage-80',ai_allowed=True,title='80페이지 전체 분석 · 격리 검증 자료')
d=c.repo.update('documents',d['id'],{'blocks':parsed['blocks'],'search_text':'\n'.join(b['text'] for b in parsed['blocks']),'extraction_state':parsed['state']})
with c.repo.transaction() as tx:c.library.enqueue(tx,'SUMMARY',d)
class Fake:
    def status(self):return {'state':'READY'}
    def generate(self,*args):return json.dumps({'summary':'격리 검증용 가짜 AI 결과입니다. 80페이지 전체의 구간 처리와 통합 요약 화면을 확인하기 위한 내용입니다. 실제 AI 호출은 하지 않았습니다.','topics':['보안 수업']},ensure_ascii=False)
c.maintenance.ai=Fake();c.maintenance.run_once()
assert c.library.document(d['id'])['analysis']['source_units']==80
assert c.ai.request_count==0
uvicorn.run(app,host='127.0.0.1',port=8766,access_log=False)
