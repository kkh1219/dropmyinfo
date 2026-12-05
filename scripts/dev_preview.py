"""Isolated review server. Only the explicitly named disposable test DB is reset."""
from pathlib import Path
import sys,threading,time
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'backend'))
from dropmyinfo.bootstrap.config import Config
from dropmyinfo.bootstrap.api import create_app
import uvicorn
root=Path(__file__).resolve().parents[1]
cfg=Config(database_url='postgresql+psycopg://postgres:isolated-test-password@127.0.0.1:55432/dropmyinfo_test',data_dir=root/'.runtime/preview',secrets_dir=root/'.runtime/preview/credentials',app_origin='http://127.0.0.1:8766',dev=True,bootstrap_secret='isolated-preview-bootstrap',local_secret='isolated-local',internal_secret='isolated-worker',model_dir=root/'.runtime/models/e5')
app=create_app(cfg,testing=True);c=app.state.container
c.auth.setup('preview-only-password','preview-only-password','isolated-preview-bootstrap')
for title,text in [('브랜드 경험 사례 모음','고객이 직접 참여하는 브랜드 캠페인 사례. 팝업 스토어에서 제품을 경험하고 후기를 공유하는 방식이 좋은 반응을 얻었다.'),('서비스 기획 회의록','회사 회의에서 사용자의 자료 수집 흐름을 검토했다. 파일을 보관한 뒤 자연어로 다시 찾는 것이 핵심이다.'),('학교 프로젝트 참고 메모','수업 프로젝트 자료. 조사 자료는 출처와 원문을 함께 보관하고 주장별 근거를 남긴다.'),('일상 기록','여행 중 발견한 작은 공간의 인테리어와 조명 아이디어를 기록했다.')]:
    c.library.capture('text',text,title=title,idempotency_key=title,ai_allowed=False)
def run():
    while True:
        if not c.worker.run_once():time.sleep(.5)
threading.Thread(target=run,daemon=True).start()
uvicorn.run(app,host='127.0.0.1',port=8766,access_log=False)
