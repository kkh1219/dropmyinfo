"""HTTP driving adapter. Domain services receive all dependencies explicitly."""
from dropmyinfo.application.mascot_feedback import MascotFeedback
from contextlib import asynccontextmanager
from dataclasses import dataclass
from datetime import datetime,timezone,timedelta
from pathlib import Path
from uuid import uuid4
import asyncio
import hashlib
import json
import secrets
import threading
import time
from fastapi import FastAPI,Request,UploadFile,File,Form
from fastapi.responses import JSONResponse,FileResponse,RedirectResponse,HTMLResponse,StreamingResponse
from fastapi.exceptions import RequestValidationError
from fastapi.staticfiles import StaticFiles
from dropmyinfo.bootstrap.config import Config
from dropmyinfo.domain.rules import AppError
from dropmyinfo.adapters.postgres import PostgresRepository
from dropmyinfo.adapters.storage import LocalBlobStore
from dropmyinfo.adapters.artifacts import ArtifactStore,IsolatedParser
from dropmyinfo.adapters.parsers import DocumentParser
from dropmyinfo.adapters.embedding import LocalEmbedding
from dropmyinfo.adapters.ephemeral import EphemeralSecrets
from dropmyinfo.adapters.auth import Vault,OwnerAuth,ChatGPTGateway,sha
from dropmyinfo.application.library import LibraryService,digest
from dropmyinfo.application.experiments import ExperimentService
from dropmyinfo.application.calendar import CalendarService
from dropmyinfo.application.navigation import NavigationService
from dropmyinfo.application.processing import DocumentWorker
from dropmyinfo.adapters.maintenance import BackupManager,MaintenanceRunner

@dataclass
class Container:
    repo:object; library:object; auth:object; ai:object; worker:object; maintenance:object; backups:object; artifacts:object; cfg:object

def create_app(cfg=None,testing=False):
    cfg=cfg or Config.from_env();repo=PostgresRepository(cfg.database_url);repo.initialize(testing)
    blobs=LocalBlobStore(cfg.data_dir/'originals');artifacts=ArtifactStore(cfg.data_dir/'artifacts')
    vault=Vault(cfg.secrets_dir,cfg.encryption_key);auth=OwnerAuth(repo,cfg);ai=ChatGPTGateway(vault,repo)
    embedding=LocalEmbedding(cfg.model_dir,enabled=cfg.embeddings_enabled)
    library=LibraryService(repo,blobs,embedding,ai)
    worker=DocumentWorker(repo,library,DocumentParser() if testing else IsolatedParser(),blobs,embedding,artifacts,EphemeralSecrets(repo,cfg.internal_secret))
    backups=BackupManager(repo,blobs,artifacts,cfg.data_dir/'backups');maintenance=MaintenanceRunner(repo,library,ai,blobs,artifacts,backups)
    container=Container(repo,library,auth,ai,worker,maintenance,backups,artifacts,cfg)
    experiments=ExperimentService(repo)
    calendar=CalendarService(repo)
    navigation=NavigationService(repo)
    stop=threading.Event()
    def run():
        last=0
        while not stop.is_set():
            try:
                if time.monotonic()-last>60:worker.secrets.cleanup();maintenance.schedule();last=time.monotonic()
                if not maintenance.run_once():stop.wait(.8)
            except Exception:stop.wait(2) # no secrets, document content or tokens in logs
    @asynccontextmanager
    async def lifespan(app):
        thread=None
        if not testing:thread=threading.Thread(target=run,daemon=True);thread.start()
        yield
        stop.set()
        if thread:thread.join(timeout=3)
    app=FastAPI(title='dropmyinfo',docs_url=None,redoc_url=None,lifespan=lifespan)
    app.state.container=container
    def error(e):return JSONResponse({'code':e.code,'message':e.message,'details':e.details},status_code=e.status)
    @app.exception_handler(AppError)
    async def app_error(request,e):return error(e)
    @app.exception_handler(RequestValidationError)
    async def validation(request,e):return JSONResponse({'code':'INVALID_REQUEST','message':'요청 형식과 필수 항목을 확인하세요.'},status_code=422)
    public={'/api/v1/app-state','/api/v1/owner/setup','/api/v1/session/login'}
    @app.middleware('http')
    async def guard(request,call_next):
        try:
            if request.url.path.startswith('/api/'):
                token=request.cookies.get('dmi_session','')
                if request.url.path not in public:
                    request.state.owner=auth.authenticate(token)
                    if request.method not in {'GET','HEAD','OPTIONS'}:
                        auth.protect(token,request.headers.get('origin'),request.headers.get('x-csrf-token'))
                    if repo.kv_get('maintenance',False) and request.method!='GET':raise AppError('MAINTENANCE','백업 또는 복원 중입니다. 잠시 후 다시 시도하세요.',503)
                elif request.method=='POST' and request.headers.get('origin')!=cfg.app_origin:raise AppError('CSRF_REJECTED',status=403)
            response=await call_next(request)
            response.headers['Cache-Control']='no-store';response.headers['X-Content-Type-Options']='nosniff';response.headers['Referrer-Policy']='no-referrer'
            return response
        except AppError as e:return error(e)
    def session_response(result,status=200):
        token,csrf,row=result;r=JSONResponse({'authenticated':True,'csrf_token':csrf,'session_id':row['id']},status_code=status)
        r.set_cookie('dmi_session',token,httponly=True,secure=not cfg.dev,samesite='strict',max_age=30*86400,path='/');return r
    def local(request):
        if not cfg.local_secret or not secrets.compare_digest(request.headers.get('x-dmi-local',''),cfg.local_secret):raise AppError('LOCAL_ONLY','이 동작은 맥북의 로컬 연결 화면에서 진행하세요.',403)
    def get_result(prefix,id):
        result=repo.kv_get(prefix+id)
        if not result:raise AppError('NOT_FOUND',status=404)
        return result
    @app.get('/healthz')
    def healthz():return {'status':'ok'}
    @app.get('/api/v1/app-state')
    def state(request:Request):
        result={'owner_configured':bool(repo.get('owners','owner')),'authenticated':False}
        try:
            row=auth.authenticate(request.cookies.get('dmi_session',''));result.update(authenticated=True,csrf_token=auth.csrf(request.cookies['dmi_session']),session_id=row['id'],document_count=library.topics()['total'],event_cursor=repo.latest_event_id(),features={'home_mascot':cfg.home_mascot_enabled})
        except AppError:pass
        return result
    @app.get('/api/v1/mascot-state')
    def mascot_state():return MascotFeedback(repo).snapshot(cfg.home_mascot_enabled)
    @app.post('/api/v1/owner/setup')
    def setup(body:dict):return session_response(auth.setup(body.get('password',''),body.get('confirmation',''),body.get('bootstrap','')),201)
    @app.post('/api/v1/session/login')
    def login(body:dict,request:Request):return session_response(auth.login(body.get('password',''),body.get('label','개인 기기'),request.client.host))
    @app.post('/api/v1/session/logout')
    def logout(request:Request):
        repo.remove('sessions',sha(request.cookies['dmi_session']));r=JSONResponse({'signed_out':True});r.delete_cookie('dmi_session');return r
    @app.get('/api/v1/sessions')
    def sessions():return {'items':[{k:v for k,v in x.items() if k!='csrf_hash'} for x in repo.list('sessions')]}
    @app.delete('/api/v1/sessions/{id}')
    def revoke_session(id:str):repo.remove('sessions',id);return {'revoked':True}
    @app.get('/api/v1/experiments')
    def experiment_catalog():return experiments.catalog()
    @app.patch('/api/v1/experiments/settings')
    def configure_experiments(body:dict):return experiments.configure(body)
    @app.get('/api/v1/experiments/rediscovery')
    def rediscovery(min_age_days:int=7,limit:int=6):return experiments.rediscover(min_age_days,limit)
    @app.get('/api/v1/health')
    def health():return {'database':'READY','embedding':{'ready':embedding.ready,'revision':embedding.revision},'ai':ai.status(),'maintenance':repo.kv_get('maintenance',False)}
    @app.get('/api/v1/navigation/tree')
    def navigation_tree():return navigation.tree()
    @app.get('/api/v1/calendar')
    def calendar_month(month:str,include_hidden:bool=False):return calendar.month(month,include_hidden)
    @app.post('/api/v1/calendar/entries')
    def save_calendar_entry(body:dict):return calendar.save(body)
    @app.post('/api/v1/captures',status_code=201)
    def capture(body:dict):return library.capture(body.get('kind','text'),body.get('content',''),body.get('title',''),body.get('idempotency_key',''),body.get('ai_allowed'))
    @app.post('/api/v1/uploads',status_code=201)
    def upload(file:UploadFile=File(...),idempotency_key:str=Form(...),ai_allowed:bool=Form(True)):return library.ingest(file.file,file.filename or 'file',file.content_type,idempotency_key,ai_allowed)
    @app.get('/api/v1/documents')
    def documents(cursor:int=0,limit:int=40,trash:bool=False,type:str|None=None,topic:str|None=None):return library.documents({k:v for k,v in {'type':type,'topic':topic}.items() if v},cursor,limit,trash)
    @app.get('/api/v1/documents/{id}')
    def document(id:str):return library.document(id)
    @app.patch('/api/v1/documents/{id}')
    def patch_document(id:str,body:dict):return library.patch_document(id,body)
    def revision(id,revision_id=None):
        d=library.document(id,include_deleted=True);rev=repo.get('revisions',revision_id or d['revision_id'])
        if not rev or rev['document_id']!=id:raise AppError('NOT_FOUND',status=404)
        return rev
    @app.post('/api/v1/documents/{id}/analyze',status_code=202)
    def request_analysis(id:str,body:dict):return library.request_analysis(id,body)
    @app.get('/api/v1/documents/{id}/original')
    def original(id:str,revision_id:str|None=None,inline:bool=False):
        rev=revision(id,revision_id);p=blobs.path(rev['sha256'])
        if not p.exists():raise AppError('MISSING_ORIGINAL',status=503)
        allowed={'PDF':'application/pdf','PNG':'image/png','JPG':'image/jpeg','JPEG':'image/jpeg','WEBP':'image/webp'}
        mime=allowed.get(rev['file_type'],'application/octet-stream')
        return FileResponse(p,media_type=mime,filename=rev['file_name'],content_disposition_type='inline' if inline and rev['file_type'] in allowed else 'attachment')
    @app.get('/api/v1/documents/{id}/preview-info')
    def preview_info(id:str,revision_id:str|None=None):
        rev=revision(id,revision_id);p=blobs.path(rev['sha256'])
        if not p.is_file():raise AppError('MISSING_ORIGINAL','보관된 원본을 찾을 수 없습니다.',503)
        return artifacts.preview_info(p,rev['id'],rev['file_type'])
    @app.get('/api/v1/documents/{id}/preview')
    def preview(id:str,revision_id:str|None=None):
        rev=revision(id,revision_id);p=artifacts.preview(rev['id'])
        if not p.exists():raise AppError('NO_PREVIEW','미리보기를 생성하지 못했습니다. 원본을 다운로드하세요.',404)
        return FileResponse(p,media_type='application/pdf',content_disposition_type='inline')
    @app.get('/api/v1/documents/{id}/revisions')
    def revisions(id:str):library.document(id);return {'items':repo.list('revisions',document_id=id)}
    @app.post('/api/v1/documents/{id}/revisions',status_code=201)
    def add_revision(id:str,file:UploadFile=File(...),expected_version:int=Form(...),idempotency_key:str=Form(...)):return library.add_revision(id,file.file,file.filename or 'file',file.content_type,idempotency_key,expected_version)
    @app.get('/api/v1/documents/{id}/content')
    def revision_content(id:str,revision_id:str):
        rev=revision(id,revision_id);d=library.document(id)
        if d['revision_id']==revision_id:return {'blocks':d['blocks'],'state':d['extraction_state']}
        p=artifacts.folder(revision_id)/'extraction.json'
        if not p.exists():raise AppError('NO_CONTENT','이 버전은 원본 파일에서 확인하세요.',404)
        return json.loads(p.read_text())
    @app.post('/api/v1/documents/{id}/unlock',status_code=202)
    def unlock(id:str,body:dict):
        d=library.document(id);password=body.get('password','')
        if d['version']!=body.get('expected_version'):raise AppError('VERSION_CONFLICT',status=409)
        if d['file_type']!='PDF' or d['extraction_state']!='LOCKED' or not isinstance(password,str) or not 1<=len(password)<=256:raise AppError('INVALID_UNLOCK','잠긴 PDF의 암호를 입력하세요.',422)
        with repo.transaction() as tx:
            current=tx.get('documents',id,lock=True)
            if not current or current['deleted_at'] or current['version']!=body.get('expected_version'):raise AppError('VERSION_CONFLICT',status=409)
            jobs=[j for j in tx.list('jobs',document_id=id) if j['stage']=='EXTRACT' and j['revision_id']==d['revision_id']]
            if not jobs:raise AppError('NOT_FOUND',status=404)
            job=jobs[-1]
            ticket=EphemeralSecrets(tx,cfg.internal_secret).put(password)
            result=tx.update('jobs',job['id'],{'state':'PENDING','payload':{'password_ticket':ticket},'available_at':datetime.now(timezone.utc),'error_code':''},job['version'])
            tx.emit('job.changed',id,job_id=job['id']);return {'job_id':result['id'],'state':result['state']}
    @app.post('/api/v1/documents/{id}/trash')
    def trash(id:str,body:dict):return library.trash(id,body.get('expected_version'))
    @app.post('/api/v1/documents/{id}/restore')
    def restore(id:str,body:dict):return library.trash(id,body.get('expected_version'),True)
    @app.post('/api/v1/documents/{id}/purge',status_code=202)
    def purge(id:str,body:dict):return library.purge(id,body.get('expected_version'))
    @app.post('/api/v1/calculations')
    def calculate(body:dict):return library.calculate(body)
    @app.post('/api/v1/search')
    def search(body:dict):return library.search(body.get('query',''),body.get('filters',{}),body.get('cursor',0),body.get('limit',30))
    @app.get('/api/v1/map')
    def map_data(topic:str|None=None,search_token:str|None=None):return library.map(topic,search_token)
    @app.get('/api/v1/topics')
    def topics():return library.topics()
    @app.post('/api/v1/topics',status_code=201)
    def topic(body:dict):return library.create_topic(body.get('name',''))
    @app.patch('/api/v1/topics/{id}')
    def rename_topic(id:str,body:dict):
        name=body.get('name','').strip()
        if not name or len(name)>30:raise AppError('INVALID_TOPIC',status=422)
        with repo.transaction() as tx:
            tx.advisory('topic:'+name)
            if any(t['name']==name and t['id']!=id for t in tx.list('topics')):raise AppError('DUPLICATE_TOPIC',status=409)
            return tx.update('topics',id,{'name':name},body.get('expected_version',-1))
    @app.put('/api/v1/documents/{id}/topics')
    def assign_topics(id:str,body:dict):return library.assign_topics(id,body)
    @app.get('/api/v1/relations')
    def relations():return {'items':repo.list('relations')}
    @app.post('/api/v1/relations',status_code=201)
    def manual_relation(body:dict):return library.manual_relation(body)
    @app.delete('/api/v1/relations/{id}')
    def remove_relation(id:str,body:dict):
        with repo.transaction() as tx:
            r=tx.get('relations',id,lock=True)
            if not r:raise AppError('NOT_FOUND',status=404)
            if r['version']!=body.get('expected_version'):raise AppError('VERSION_CONFLICT',status=409)
            tx.remove('relations',id);tx.emit('map.changed');return {'removed':True}
    @app.get('/api/v1/annotations')
    def annotations():return {'items':repo.list('annotations')}
    @app.get('/api/v1/annotations/{id}')
    def annotation(id:str):return library.annotation(id)
    @app.post('/api/v1/annotations',status_code=201)
    def save_note(body:dict):return library.save_annotation(body)
    @app.patch('/api/v1/annotations/{id}')
    def patch_note(id:str,body:dict):return library.save_annotation(body,id)
    @app.get('/api/v1/annotations/{id}/versions')
    def note_versions(id:str):library.annotation(id);return {'items':repo.list('annotation_versions',annotation_id=id)}
    @app.post('/api/v1/scope-snapshots',status_code=201)
    def scope(body:dict):return library.scope(body)
    @app.post('/api/v1/answers',status_code=202)
    def answer(body:dict):return library.answer(body)
    @app.get('/api/v1/answers/{id}')
    def answer_result(id:str):return get_result('answer-result:',id)
    @app.post('/api/v1/answers/{id}/cancel')
    def cancel_answer(id:str):
        result=get_result('answer-result:',id)
        with repo.transaction() as tx:
            current=tx.get('jobs',id,lock=True)
            if current['state'] not in {'PENDING','RUNNING'}:return result
            tx.update('jobs',id,{'state':'CANCELLED'});result['state']='CANCELLED';tx.kv_set('answer-result:'+id,result);tx.emit('job.changed',current.get('document_id'),job_id=id,stage=current['stage'],state='CANCELED')
        return result
    @app.post('/api/v1/edit-proposals',status_code=202)
    def propose_edit(body:dict):return library.edit_proposal(body)
    @app.get('/api/v1/edit-proposals/{id}')
    def edit_result(id:str):return get_result('proposal:',id)
    @app.get('/api/v1/jobs')
    def jobs():return {'items':sorted(repo.list('jobs'),key=lambda j:j['created_at'],reverse=True)[:500],'paused':library.settings()['paused']}
    @app.post('/api/v1/jobs/{id}/retry')
    def retry(id:str,body:dict):
        j=repo.get('jobs',id)
        if not j:raise AppError('NOT_FOUND',status=404)
        if j['state'] in {'RUNNING','READY'}:raise AppError('JOB_NOT_RETRYABLE',status=409)
        with repo.transaction() as tx:
            result=tx.update('jobs',id,{'state':'PENDING','available_at':datetime.now(timezone.utc),'error_code':'','lease_token':None},body.get('expected_version',-1))
            tx.emit('job.changed',j.get('document_id'),job_id=id,stage=j['stage'],state='PENDING');return result
    @app.get('/api/v1/settings')
    def settings():return library.settings()
    @app.patch('/api/v1/settings')
    def update_settings(body:dict):return library.update_settings(body)
    @app.get('/api/v1/ai/status')
    def ai_status():return ai.status()
    @app.get('/api/v1/ai/models')
    def ai_models():return {'items':ai.models()}
    @app.post('/api/v1/ai/model')
    def select_model(body:dict):return ai.select_model(body.get('slug',''))
    @app.get('/api/v1/ai/options')
    def ai_options():return ai.options()
    @app.patch('/api/v1/ai/options')
    def save_ai_options(body:dict):return ai.update_options(body)
    @app.post('/api/v1/ai/connect')
    def connect(request:Request):
        intent=secrets.token_urlsafe(32);repo.kv_set('connect:'+intent,{'session':request.state.owner['id'],'expires':(datetime.now(timezone.utc)+timedelta(minutes=5)).isoformat()})
        return {'url':'http://127.0.0.1:8080/local/ai/start?intent='+intent,'expires_in':300}
    @app.get('/local/ai/start')
    def local_start(request:Request,intent:str):
        local(request);v=repo.kv_get('connect:'+intent)
        if not v or v['expires']<datetime.now(timezone.utc).isoformat():raise AppError('INTENT_EXPIRED',status=409)
        repo.kv_set('connect:'+intent,None);return RedirectResponse(ai.begin(v['session']),status_code=303)
    @app.get('/auth/callback')
    def callback(request:Request):
        local(request);ai.callback(dict(request.query_params));return RedirectResponse(cfg.app_origin+'/#/ai',status_code=303)
    @app.post('/api/v1/ai/disconnect')
    def disconnect():return ai.disconnect()
    @app.get('/api/v1/exports/metadata')
    def metadata_export():
        return JSONResponse({'format':'dropmyinfo-metadata','version':1,'originalFilesIncluded':False,'exported_at':datetime.now(timezone.utc).isoformat(),'documents':repo.list('documents'),'annotations':repo.list('annotations'),'topics':repo.list('topics'),'relations':repo.list('relations')},headers={'Content-Disposition':'attachment; filename="dropmyinfo-metadata.json"'})
    @app.get('/api/v1/exports/diagnostics')
    def diagnostics_export():
        jobs=repo.list('jobs');states={}
        for j in jobs:states[j['state']]=states.get(j['state'],0)+1
        return JSONResponse({'version':'0.1.0','schema_version':1,'document_count':library.topics()['total'],'job_states':states,'embedding_ready':embedding.ready,'model_revision':embedding.revision,'ai_state':ai.status()['state'],'created_at':datetime.now(timezone.utc).isoformat()},headers={'Content-Disposition':'attachment; filename="dropmyinfo-diagnostics.json"'})
    @app.get('/api/v1/backups')
    def backup_list():
        rows=repo.list('settings_and_operations');return {'items':sorted([r['value'] for r in rows if r['id'].startswith('backup:')],key=lambda b:b.get('created_at',''),reverse=True)}
    @app.post('/api/v1/backups',status_code=202)
    def backup():return backups.create()
    @app.get('/api/v1/backups/{id}')
    def backup_info(id:str):return get_result('backup:',id)
    @app.get('/api/v1/backups/{id}/download')
    def backup_download(id:str):
        info=get_result('backup:',id)
        if info['state']!='READY':raise AppError('BACKUP_NOT_READY',status=409)
        return FileResponse(backups.root/(id+'.zip'),filename='dropmyinfo-'+id+'.zip',media_type='application/zip')
    @app.post('/api/v1/restores/validate',status_code=201)
    def validate_restore(file:UploadFile=File(...)):return backups.upload(file.file)
    @app.post('/api/v1/restores/{id}/intent')
    def restore_intent(id:str,body:dict,request:Request):
        record=get_result('restore:',id)
        if record.get('state')!='VALIDATED' or record['nonce']!=body.get('nonce'):raise AppError('RESTORE_NOT_VALIDATED',status=409)
        try:auth.passwords.verify(repo.get('owners','owner')['password_hash'],body.get('password',''))
        except Exception:raise AppError('LOGIN_FAILED',status=401)
        intent=secrets.token_urlsafe(32);repo.kv_set('local-restore:'+intent,{'id':id,'nonce':record['nonce'],'session':request.state.owner['id'],'expires':(datetime.now(timezone.utc)+timedelta(minutes=5)).isoformat()})
        return {'url':'http://127.0.0.1:8080/local/restore?intent='+intent,'expires_in':300}
    @app.get('/local/restore')
    def restore_review(request:Request,intent:str):
        local(request);v=repo.kv_get('local-restore:'+intent)
        if not v or v['expires']<datetime.now(timezone.utc).isoformat() or not repo.get('sessions',v['session']):raise AppError('INTENT_EXPIRED',status=409)
        r=get_result('restore:',v['id'])
        return HTMLResponse('<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>자료함 복원 확인</title><body style="font:16px/1.7 system-ui;max-width:620px;margin:60px auto;padding:24px"><h1>이 맥북의 자료함을 복원합니다.</h1><p>자료 '+str(int(r['document_count']))+'개 · 메모 '+str(int(r['annotation_count']))+'개</p><p>현재 자료함의 복구용 백업을 먼저 생성합니다. 완료 후 모든 기기에서 다시 로그인해야 합니다.</p><form method="post" action="/local/restore/activate"><input type="hidden" name="intent" value="'+intent+'"><button style="padding:12px 20px">검사한 백업으로 복원</button></form></body></html>',headers={'Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'"})
    @app.post('/local/restore/activate')
    def local_restore(request:Request,intent:str=Form(...)):
        local(request)
        if request.headers.get('origin')!='http://127.0.0.1:8080':raise AppError('CSRF_REJECTED',status=403)
        with repo.transaction() as tx:
            tx.advisory('local-restore:'+intent);v=tx.kv_get('local-restore:'+intent)
            if not v or v['expires']<datetime.now(timezone.utc).isoformat() or not tx.get('sessions',v['session']):raise AppError('INTENT_EXPIRED',status=409)
            tx.kv_set('local-restore:'+intent,None)
        backups.activate(v['id'],v['nonce'])
        return HTMLResponse('<!doctype html><html lang="ko"><meta charset="utf-8"><title>복원 완료</title><body><h1>복원했습니다.</h1><p>자료함으로 돌아가 다시 로그인하세요.</p></body></html>',headers={'Referrer-Policy':'no-referrer'})
    @app.post('/api/v1/restores/{id}/activate')
    def activate_restore(id:str,body:dict,request:Request):
        if not cfg.dev:local(request)
        # A second password check is required before replacing the shared library.
        owner=repo.get('owners','owner')
        try:auth.passwords.verify(owner['password_hash'],body.get('password',''))
        except Exception:raise AppError('LOGIN_FAILED',status=401)
        return backups.activate(id,body.get('nonce',''))
    @app.get('/api/v1/events')
    async def events(request:Request,after:int=0):
        try:after=max(after,int(request.headers.get('last-event-id','0')))
        except ValueError:raise AppError('INVALID_CURSOR',status=422)
        async def stream():
            cursor=after
            for _ in range(60):
                if await request.is_disconnected():break
                auth.authenticate(request.cookies.get('dmi_session',''))
                for e in repo.events(cursor):
                    cursor=e['id'];yield f"id: {cursor}\ndata: {json.dumps(e,ensure_ascii=False)}\n\n"
                yield ': heartbeat\n\n';await asyncio.sleep(2)
        return StreamingResponse(stream(),media_type='text/event-stream')
    dist=Path(__file__).resolve().parents[3]/'frontend'/'dist'
    if cfg.dev and dist.exists():app.mount('/',StaticFiles(directory=dist,html=True),name='frontend')
    return app

if __name__=='__main__':
    import uvicorn
    uvicorn.run(create_app(),host='0.0.0.0',port=8000,access_log=False)
