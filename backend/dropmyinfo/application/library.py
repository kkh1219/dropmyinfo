from datetime import datetime,timezone,timedelta
from io import BytesIO
from decimal import Decimal,localcontext
from urllib.parse import urlsplit
from uuid import uuid4
import hashlib
import json
import math
import re
from dropmyinfo.domain.rules import AppError,validate_capture,safe_title,classify_topics,query_terms,query_concepts,representative_topics,rrf
from dropmyinfo.application.summarization import ALGORITHM
from dropmyinfo.domain.content_quality import source_topic,recipe_servings
from dropmyinfo.domain.retrieval import coherent_literal,specific_category_match,specific_identifier_match,interpretations,evidence_excerpt,is_question,excerpt,document_excerpt,passage_score,term_weights


DEFAULT_SETTINGS={'version':1,'file_limit_mib':200,'paused':False,'allow_ai':True,'backup_hour':3,'backup_retention':7}
COLORS=['#b29ae4','#76b9db','#6cc6ad','#d8b379','#d69eae','#8ba6bd']


def digest(data):return hashlib.sha256(json.dumps(data,ensure_ascii=False,sort_keys=True).encode()).hexdigest()
def text_blocks(text):
    parts=re.split(r'\n\s*\n',text)
    return [{'id':f'b{i+1}','text':p,'locator':{'kind':'paragraph','paragraph_id':f'b{i+1}'},'kind':'paragraph'} for i,p in enumerate(parts) if p.strip()]


class LibraryService:
    def __init__(self,repo,blobs,embedding,ai,clock=None,id_factory=None):
        self.repo,self.blobs,self.embedding,self.ai=repo,blobs,embedding,ai
        self.clock=clock or (lambda:datetime.now(timezone.utc));self.id_factory=id_factory or (lambda:str(uuid4()))

    def settings(self):return self.repo.kv_get('settings',dict(DEFAULT_SETTINGS))

    def update_settings(self,body):
        allowed={'file_limit_mib','paused','allow_ai','backup_hour','backup_retention'}
        with self.repo.transaction() as tx:
            tx.advisory('settings');s=tx.kv_get('settings',dict(DEFAULT_SETTINGS))
            if body.get('expected_version')!=s['version']:raise AppError('VERSION_CONFLICT','설정이 다른 기기에서 변경되었습니다.',409,current_version=s['version'])
            for key in allowed & body.keys():s[key]=body[key]
            if type(s['file_limit_mib']) is not int or not 1<=s['file_limit_mib']<=200:raise AppError('INVALID_LIMIT','파일 크기는 1~200 MiB 정수여야 합니다.',422)
            if type(s['backup_hour']) is not int or type(s['backup_retention']) is not int:raise AppError('INVALID_SETTING',status=422)
            if not 0<=s['backup_hour']<=23 or not 1<=s['backup_retention']<=30:raise AppError('INVALID_SETTING',status=422)
            if not all(isinstance(s[k],bool) for k in ['paused','allow_ai']):raise AppError('INVALID_SETTING',status=422)
            s['version']+=1;tx.kv_set('settings',s);tx.emit('settings.changed',version=s['version']);return s

    def capture(self,kind,content,title='',idempotency_key='',ai_allowed=None):
        validate_capture(kind,content)
        if kind=='url':content=content.strip()
        if kind=='url':title=title or urlsplit(content).hostname;filename=safe_title(title)+'.url';file_type='URL'
        else:title=title or next((line.strip() for line in content.splitlines() if line.strip()),'')[:60];filename=safe_title(title)+'.txt';file_type='TXT'
        return self.ingest(BytesIO(content.encode()),filename,'text/plain;charset=utf-8',idempotency_key,ai_allowed,kind,title,content if kind=='text' else '',content if kind=='url' else '',file_type)

    def ingest(self,stream,filename,mime,key,ai_allowed=None,source='file',title='',content='',url='',file_type=None):
        if not key or len(key)>200:raise AppError('IDEMPOTENCY_REQUIRED','수집 요청 식별자가 필요합니다.',422)
        filename=safe_title(filename);title=safe_title(title or filename.rsplit('.',1)[0]);settings=self.settings()
        sha,size,temp=self.blobs.stage(stream,settings['file_limit_mib']*1024**2)
        file_type=file_type or filename.rsplit('.',1)[-1].upper() if '.' in filename else 'FILE'
        allowed=settings['allow_ai'] if ai_allowed is None else bool(ai_allowed)
        payload_hash=digest([filename,title,mime,sha,allowed,source]);key='capture:'+key
        try:
            with self.repo.transaction() as tx:
                tx.advisory(key);prior=tx.get('idempotency',key)
                if prior:
                    if prior['payload_hash']!=payload_hash:raise AppError('IDEMPOTENCY_CONFLICT','같은 요청 ID에 다른 내용이 포함되어 있습니다.',409)
                    return self.public_document(tx.get('documents',prior['result']['id']))
                tx.advisory('blob:'+sha);self.blobs.finalize(sha,temp)
                if not tx.get('blobs',sha):tx.insert('blobs',{'sha256':sha,'size':size})
                doc_id,revision=self.id_factory(),self.id_factory()
                topics=self._topics(tx,classify_topics(title+' '+content[:5000]))
                data={'id':doc_id,'title':title,'file_name':filename,'mime':mime or 'application/octet-stream','file_type':file_type,'source_type':source,'revision_id':revision,'sha256':sha,'size':size,'ai_allowed':allowed,'search_text':content,'blocks':text_blocks(content),'topic_ids':topics,'summary':content[:240] if content else '', 'summary_kind':'excerpt' if content else 'none','extraction_state':'READY' if content else 'UNSUPPORTED' if source=='url' else 'PENDING','search_state':'LEXICAL_READY' if content else 'PENDING','ai_state':'PENDING' if allowed else 'SKIPPED_POLICY','url':url,'warning':'링크는 보관했습니다. 공개 본문을 수집 중입니다.' if source=='url' else ''}
                doc=tx.insert('documents',data)
                tx.insert('revisions',{'id':revision,'document_id':doc_id,'sha256':sha,'size':size,'file_name':filename,'mime':mime,'file_type':file_type})
                self.enqueue(tx,'INDEX' if content else 'URL_FETCH' if source=='url' else 'EXTRACT',doc)
                tx.insert('idempotency',{'id':key,'payload_hash':payload_hash,'result':{'id':doc_id}})
                tx.emit('document.captured',doc_id,revision_id=revision,version=doc['version'])
                return self.public_document(doc)
        finally:temp.unlink(missing_ok=True)

    def add_revision(self,id,stream,filename,mime,key,expected):
        if not key or len(key)>200:raise AppError('IDEMPOTENCY_REQUIRED',status=422)
        if type(expected) is not int:raise AppError('VERSION_REQUIRED',status=422)
        sha,size,temp=self.blobs.stage(stream,self.settings()['file_limit_mib']*1024**2)
        filename=safe_title(filename);kind=filename.rsplit('.',1)[-1].upper() if '.' in filename else 'FILE'
        request_key='revision:'+key;hashed=digest([id,sha,filename,mime,expected])
        try:
            with self.repo.transaction() as tx:
                tx.advisory(request_key);prior=tx.get('idempotency',request_key)
                if prior:
                    if prior['payload_hash']!=hashed:raise AppError('IDEMPOTENCY_CONFLICT',status=409)
                    return prior['result']
                old=tx.get('documents',id,lock=True)
                if not old or old['deleted_at']:raise AppError('NOT_FOUND',status=404)
                if old['version']!=expected:raise AppError('VERSION_CONFLICT',status=409,current_version=old['version'])
                tx.advisory('blob:'+sha);self.blobs.finalize(sha,temp)
                if not tx.get('blobs',sha):tx.insert('blobs',{'sha256':sha,'size':size})
                revision=self.id_factory();tx.insert('revisions',{'id':revision,'document_id':id,'sha256':sha,'size':size,'file_name':filename,'mime':mime or 'application/octet-stream','file_type':kind})
                d=tx.update('documents',id,{'revision_id':revision,'sha256':sha,'size':size,'file_name':filename,'mime':mime or 'application/octet-stream','file_type':kind,'source_type':'file','url':'','extraction_state':'PENDING','search_state':'PENDING','ai_state':'PENDING' if old['ai_allowed'] else 'SKIPPED_POLICY','search_text':'','blocks':[],'summary':'','summary_kind':'none','warning':''},expected)
                for relation in tx.list('relations'):
                    if relation['kind']!='manual' and id in {relation['from_id'],relation['to_id']}:tx.remove('relations',relation['id'])
                self.enqueue(tx,'EXTRACT',d);result=self.public_document(d)
                tx.insert('idempotency',{'id':request_key,'payload_hash':hashed,'result':result});tx.emit('document.revised',id,revision_id=revision);return result
        finally:temp.unlink(missing_ok=True)

    def refresh_url_extraction(self,id,page,expected_version):
        """Explicit local repair: keep the old extraction, use a new source revision.

        The public URL is fetched by an adapter before this call; no external I/O
        or inference is performed here. Reanalysis requires a separate request.
        """
        content=page.get('text','')
        if not isinstance(content,str) or not content.strip() or len(content)>250000:raise AppError('NO_EVIDENCE','공개 본문을 확인하지 못했습니다.',422)
        with self.repo.transaction() as tx:
            d=tx.get('documents',id,lock=True)
            if not d or d['deleted_at']:raise AppError('NOT_FOUND',status=404)
            if type(expected_version) is not int or d['version']!=expected_version:raise AppError('VERSION_CONFLICT',status=409)
            if d['source_type']!='url':raise AppError('NOT_A_URL',status=422)
            if any(j['stage']=='SUMMARY' and j['state']=='RUNNING' for j in tx.list('jobs',document_id=id)):raise AppError('DOCUMENT_BUSY','진행 중인 분석이 끝난 뒤 다시 시도하세요.',409)
            old_revision=d['revision_id'];revision=self.id_factory()
            tx.kv_set('url-extraction-history:v1:'+old_revision,{'schema_version':1,'document_id':id,'revision_id':old_revision,'title':d['title'],'search_text':d['search_text'],'blocks':d['blocks'],'summary':d['summary'],'summary_kind':d['summary_kind'],'analysis':tx.kv_get('summary-report:v1:'+id)})
            tx.insert('revisions',{'id':revision,'document_id':id,'sha256':d['sha256'],'size':d['size'],'file_name':d['file_name'],'mime':d['mime'],'file_type':d['file_type']})
            title=safe_title(page.get('title') or d['title']) if d['title']==urlsplit(d['url']).hostname else d['title']
            changes={'revision_id':revision,'title':title,'search_text':content,'blocks':text_blocks(content),'summary':content[:240],'summary_kind':'excerpt','extraction_state':'READY','search_state':'LEXICAL_READY','ai_state':'NOT_REQUESTED' if d['ai_allowed'] else 'SKIPPED_POLICY','warning':'댓글·메뉴를 제외해 수집한 공개 웹 본문입니다. 이전 AI 요약은 이전 원문 버전에 보관했습니다.'}
            if not d['manual_topics']:changes['topic_ids']=self._topics(tx,classify_topics(title+' '+content[:5000]))
            updated=tx.update('documents',id,changes,expected_version)
            tx.kv_set('url-extractor:v1:'+revision,{'schema_version':1,'extractor_version':page.get('extractor_version',2),'method':page.get('extraction_method','article')})
            for relation in tx.list('relations'):
                if relation['kind']!='manual' and id in {relation['from_id'],relation['to_id']}:tx.remove('relations',relation['id'])
            self.enqueue(tx,'INDEX',updated,{'skip_auto_ai':True})
            tx.emit('document.revised',id,revision_id=revision,version=updated['version'])
            return self.public_document(updated)

    def refresh_ocr_extraction(self,id,result,expected_version):
        """Owner-reviewed OCR repair; preserve bytes, old extraction and AI summary.

        No public auto-repair endpoint: the caller must compare against the image.
        Existing source citations remain available through the archived revision.
        """
        blocks=result.get('blocks',[])
        if result.get('state') not in {'READY','PARTIAL'} or not blocks or len(blocks)>10000 or any(not isinstance(b.get('text'),str) or not b.get('id') or not isinstance(b.get('locator'),dict) for b in blocks):raise AppError('NO_EVIDENCE',status=422)
        content='\n\n'.join(b['text'] for b in blocks)
        if not content.strip() or len(content)>4_000_000:raise AppError('NO_EVIDENCE',status=422)
        with self.repo.transaction() as tx:
            d=tx.get('documents',id,lock=True)
            if not d or d['deleted_at']:raise AppError('NOT_FOUND',status=404)
            if type(expected_version) is not int or d['version']!=expected_version:raise AppError('VERSION_CONFLICT',status=409)
            if d['file_type'] not in {'PNG','JPG','JPEG','WEBP','GIF','TIFF','BMP','HEIC','PDF'}:raise AppError('NOT_AN_IMAGE',status=422)
            if any(j['stage'] in {'EXTRACT','INDEX','SUMMARY'} and j['state'] in {'PENDING','RUNNING'} for j in tx.list('jobs',document_id=id)):raise AppError('DOCUMENT_BUSY',status=409)
            previous=d['revision_id'];revision=self.id_factory()
            archive='summary-report:v1:'+id+':review:ocr:'+previous
            tx.kv_set(archive,{'schema_version':1,'ocr_policy_version':2,'document_id':id,'revision_id':previous,'search_text':d['search_text'],'blocks':d['blocks'],'summary':d['summary'],'summary_kind':d['summary_kind'],'analysis':tx.kv_get('summary-report:v1:'+id),'reviewed_at':self.clock().isoformat()})
            tx.insert('revisions',{'id':revision,'document_id':id,'sha256':d['sha256'],'size':d['size'],'file_name':d['file_name'],'mime':d['mime'],'file_type':d['file_type']})
            updated=tx.update('documents',id,{'revision_id':revision,'blocks':blocks,'search_text':content,'extraction_state':result['state'],'search_state':'LEXICAL_READY','ai_state':'NOT_REQUESTED' if d['ai_allowed'] else 'SKIPPED_POLICY','warning':result.get('warning','')+' 원본과 대조해 교정한 본문입니다. 기존 AI 요약은 이전 추출 기준으로 보관했습니다.'},expected_version)
            for relation in tx.list('relations'):
                if relation['kind']!='manual' and id in {relation['from_id'],relation['to_id']}:tx.remove('relations',relation['id'])
            self.enqueue(tx,'INDEX',updated,{'skip_auto_ai':True})
            tx.emit('document.revised',id,revision_id=revision,version=updated['version'])
            return self.public_document(updated)

    def request_analysis(self,id,body):
        key=body.get('idempotency_key','')
        if not isinstance(key,str) or not key or len(key)>200:raise AppError('IDEMPOTENCY_REQUIRED',status=422)
        status=self.ai.status()
        if not status.get('granted'):raise AppError('WAITING_AUTH',status=409)
        if status.get('cost_policy')!='VERIFIED_PLAN_ONLY':raise AppError('COST_POLICY_UNVERIFIED',status=409)
        with self.repo.transaction() as tx:
            tx.advisory('summary-request:'+id)
            prior=tx.get('idempotency','summary-request:'+key)
            if prior:
                if prior['payload_hash']!=digest([id,body]):raise AppError('IDEMPOTENCY_CONFLICT',status=409)
                return prior['result']
            d=tx.get('documents',id,lock=True)
            if not d or d['deleted_at']:raise AppError('NOT_FOUND',status=404)
            if type(body.get('expected_version')) is not int or d['version']!=body['expected_version']:raise AppError('VERSION_CONFLICT',status=409)
            if not d['ai_allowed']:raise AppError('POLICY_BLOCKED',status=409)
            if not d['blocks']:raise AppError('NO_EVIDENCE','본문 추출 후 분석할 수 있습니다.',409)
            active=next((j for j in tx.list('jobs',document_id=id) if j['stage']=='SUMMARY' and j.get('revision_id')==d['revision_id'] and j['state'] in {'RUNNING','PENDING'}),None)
            report=tx.kv_get('summary-report:v1:'+id)
            if not active and report and report.get('revision_id')==d['revision_id'] and report.get('state') not in {'READY','RUNNING','PENDING'}:
                from dropmyinfo.application.summarization import fingerprint
                cached=tx.kv_get('summary-checkpoint:v1:'+report['job_id'])
                task=tx.get('jobs',report['job_id'])
                if cached and cached.get('signature')==fingerprint([ALGORITHM,d['revision_id'],d['blocks']]) and task and task['state'] not in {'READY','RUNNING','CANCELLED'}:
                    active=tx.update('jobs',task['id'],{'state':'PENDING','available_at':self.clock(),'error_code':'','lease_token':None,'lease_until':None})
            if not active:
                active=tx.insert('jobs',{'id':self.id_factory(),'document_id':id,'revision_id':d['revision_id'],'stage':'SUMMARY','effect_key':'manual-summary:'+key,'payload':{'algorithm_version':ALGORITHM}})
                tx.update('documents',id,{'ai_state':'PENDING'})
                tx.emit('document.analysis.queued',id,job_id=active['id'])
            if active['state']=='PENDING':
                progress=report if report and report.get('job_id')==active['id'] else {'schema_version':1,'algorithm_version':ALGORITHM,'job_id':active['id'],'document_id':id,'revision_id':d['revision_id'],'total_parts':0,'completed_parts':0,'sections':[],'coverage':'extracted_text','extraction_state':d['extraction_state']}
                tx.kv_set('summary-report:v1:'+id,{**progress,'state':'PENDING','stage':'queued'})
            result={'job_id':active['id'],'state':active['state']}
            tx.insert('idempotency',{'id':'summary-request:'+key,'payload_hash':digest([id,body]),'result':result})
            return result

    def manual_relation(self,body):
        left=body.get('from_id','');right=body.get('to_id','');reason=body.get('reason','').strip()
        if left==right or not reason or len(reason)>1000:raise AppError('INVALID_RELATION','서로 다른 자료와 관계의 이유를 입력하세요.',422)
        with self.repo.transaction() as tx:
            tx.advisory('relation:'+':'.join(sorted([left,right])))
            for id in [left,right]:
                d=tx.get('documents',id,lock=True)
                if not d or d['deleted_at']:raise AppError('NOT_FOUND',status=404)
            match=next((r for r in tx.list('relations') if r['kind']=='manual' and {r['from_id'],r['to_id']}=={left,right}),None)
            if match:return match
            row=tx.insert('relations',{'id':self.id_factory(),'from_id':left,'to_id':right,'kind':'manual','evidence':{'reason':reason}});tx.emit('map.changed');return row

    def _topics(self,tx,names):
        ids=[]
        for name in dict.fromkeys(names):
            name=safe_title(name)[:30]
            if not name:continue
            tx.advisory('topic:'+name)
            match=next((t for t in tx.list('topics') if t['name']==name),None)
            if not match:
                topics=tx.list('topics');n=len(topics);a=n*2.399
                match=tx.insert('topics',{'id':self.id_factory(),'name':name,'color':COLORS[n%len(COLORS)],'position':[math.cos(a)*200,math.sin(a)*130,math.sin(n)*80]})
            ids.append(match['id'])
        return ids

    def enqueue(self,tx,stage,doc,payload=None):
        derived=digest([doc.get('blocks',[]),self.embedding.revision])[:16] if stage in {'INDEX','MAP','SUMMARY'} else 'original'
        if stage=='MAP':derived=digest([doc.get('blocks',[]),sorted(doc.get('topic_ids',[]))])[:16]
        version=f'v{ALGORITHM}' if stage=='SUMMARY' else 'v2' if stage=='MAP' else 'v1'
        effect=f"{doc['revision_id']}:{stage}:{version}:{derived}"
        if any(j['effect_key']==effect for j in tx.list('jobs',document_id=doc['id'])):return None
        return tx.insert('jobs',{'id':self.id_factory(),'document_id':doc['id'],'revision_id':doc['revision_id'],'stage':stage,'effect_key':effect,'payload':payload or {}})

    def public_document(self,d):
        if not d:raise AppError('NOT_FOUND','자료를 찾을 수 없습니다.',404)
        result=dict(d);result['original_state']='CAPTURED';result['date']=d['created_at'][:10]
        result['status']='ready' if d['search_state']=='HYBRID_READY' else 'partial' if d['extraction_state']=='PARTIAL' else 'ready' if d['search_text'] else 'link' if d['file_type']=='URL' else 'original'
        return result

    def document(self,id,include_deleted=False):
        d=self.repo.get('documents',id)
        if not d or d['deleted_at'] and not include_deleted:raise AppError('NOT_FOUND','삭제되었거나 존재하지 않는 자료입니다.',404)
        result=self.public_document(d);result['default_note_id']=self.repo.kv_get('document-note:'+id)
        report=self.repo.kv_get('summary-report:v1:'+id)
        result['analysis']=report if report and report.get('revision_id')==d['revision_id'] else None
        return result

    def documents(self,filters=None,cursor=0,limit=40,trash=False):
        cursor=max(0,int(cursor));limit=min(100,max(1,int(limit)))
        docs,total=self.repo.document_page(filters or {},trash,cursor,limit)
        return {'items':[self.public_document(d) for d in docs],'total':total,'next_cursor':cursor+limit if cursor+limit<total else None}

    @staticmethod
    def matches(d,f):
        return (not f.get('topic') or (not d['topic_ids'] if f['topic']=='unclassified' else f['topic'] in d['topic_ids'])) and (not f.get('type') or d['file_type']==f['type']) and (not f.get('group') or f['group'] in d['topic_ids']) and (not f.get('topic_ids') or set(f['topic_ids'])<=set(d['topic_ids'])) and (not f.get('status') or d['extraction_state']==f['status']) and (not f.get('dateFrom') or d['created_at'][:10]>=f['dateFrom']) and (not f.get('dateTo') or d['created_at'][:10]<=f['dateTo']) and (not f.get('source_type') or d['source_type']==f['source_type'])

    def search(self,query,filters=None,cursor=0,limit=30):
        query=query.strip()
        if not query or len(query)>2000:raise AppError('INVALID_QUERY','검색어는 1~2000자로 입력하세요.',422)
        f=filters or {}
        for name in ['dateFrom','dateTo']:
            if f.get(name):
                try:
                    if len(f[name])!=10:raise ValueError()
                    datetime.strptime(f[name],'%Y-%m-%d')
                except (ValueError,TypeError):raise AppError('INVALID_DATE_RANGE','날짜는 YYYY-MM-DD 형식으로 입력하세요.',422)
        if f.get('dateFrom') and f.get('dateTo') and f['dateFrom']>f['dateTo']:raise AppError('INVALID_DATE_RANGE','시작일이 종료일보다 늦습니다.',422)
        terms=query_terms(query);concepts=query_concepts(query)
        lexical=self.repo.lexical_ids(terms,{**f,'_query_concepts':query_concepts(query)})
        loaded={}
        if len(concepts)>1:
            topics={t['id']:t['name'] for t in self.repo.list('topics')};valid=set()
            for start in range(0,len(lexical),200):
                for document in self.repo.search_evidence(lexical[start:start+200]):
                    if coherent_literal(document,concepts,[topics[id] for id in document['topic_ids'] if id in topics]):valid.add(document['id'])
                    if len(loaded)<100:loaded[document['id']]=document
            lexical=[id for id in lexical if id in valid]
        semantic=[]
        if self.embedding.ready:
            try:semantic=self.repo.vector_search(self.embedding.encode([query],query=True)[0],{**f,'_model_revision':self.embedding.revision})
            except (ValueError,RuntimeError):pass
        ids=rrf([lexical,[d['id'] for d in semantic]])
        if any(set(g).intersection({'요리','레시피','조리법'}) for g in concepts) and len(concepts)>1:
            valid=set()
            for start in range(0,len(ids),200):
                for document in self.repo.search_evidence(ids[start:start+200]):
                    if specific_category_match(document,concepts):valid.add(document['id'])
            ids=[id for id in ids if id in valid]
        if any(re.fullmatch(r'\d+(?:\.\d+)+|\d+[- ]?(?:rtt|way)|[a-z][a-z0-9+#-]+',term) for group in concepts for term in group):
            valid=set()
            for start in range(0,len(ids),200):
                for document in self.repo.search_evidence(ids[start:start+200]):
                    if specific_identifier_match(document,concepts):valid.add(document['id'])
            ids=[id for id in ids if id in valid]
        from zoneinfo import ZoneInfo
        from dropmyinfo.application.calendar import CalendarService
        calendar=CalendarService(self.repo,self.clock).search(query,self.clock().astimezone(ZoneInfo('Asia/Seoul')).date())
        if calendar is not None:
            calendar_ids=list(dict.fromkeys(x['document_id'] for x in sorted(calendar['items'],key=lambda x:(x['date'],x['id']))))
            ids=[id for id in calendar_ids if (f.get('document_ids') is None or id in f['document_ids']) and (d:=self.repo.get('documents',id)) and self.matches(d,f)]
        semantic_matches={d['id']:d for d in semantic}
        if is_question(query) or re.search(r'차이|비교',query):
            for id in ids[:100]:
                if d:=self.repo.get('documents',id):loaded[id]=d
            rank={id:i for i,id in enumerate(ids)}
            ids=sorted(ids[:100],key=lambda id:(-document_excerpt(loaded.get(id,{}).get('blocks',[]),terms)[0]['score'],rank[id]))+ids[100:]

        items=[]
        cursor=max(0,int(cursor));limit=min(100,max(1,int(limit)))
        for id in ids[cursor:cursor+limit]:
            d=loaded.get(id) or self.repo.get('documents',id)
            if not d or d['deleted_at'] or not self.matches(d,f):continue
            result=self.public_document({**d,'blocks':[],'search_text':d['search_text'][:300]})
            passage,block=document_excerpt(d['blocks'],terms,d['title'])
            match=semantic_matches.get(id,{})
            if not passage['score'] and match.get('_match_text'):
                passage=excerpt(match['_match_text'],terms)
                if passage['parts']:passage['parts'][0]['strong']=True
                result['locator']=match.get('_match_locator')
                result['block_id']=next(iter(match.get('_match_block_ids') or []),None)
            else:
                result['locator']=block['locator'] if block else None
                result['block_id']=block['id'] if block else None
            result['snippet']=passage['text'];result['snippet_parts']=passage['parts']
            if calendar is not None:
                events=[e for e in calendar['items'] if e['document_id']==id]
                first=events[0];result['locator']=first['locator'];result['block_id']=first['block_id']
                result['snippet']='\n'.join(e['date']+' · '+e['title']+(' (확정)' if e['state']=='saved' else ' (원문 후보)') for e in events)
                result['snippet_parts']=[{'text':result['snippet'],'strong':True}]
            items.append(result)
        meaning_docs=[]
        if len(concepts)==1 and len(concepts[0])==1 and re.fullmatch(r'[a-z]{2,8}',concepts[0][0]):
            for start in range(0,len(ids),200):meaning_docs.extend(self.repo.search_evidence(ids[start:start+200]))
        meanings=interpretations(query,meaning_docs)
        snapshot={'schema_version':4,'ids':ids,'created_at':self.clock().isoformat(),'filters':f,'interpretations':meanings}
        if calendar is not None:snapshot['calendar']=calendar
        token=self.id_factory();self.repo.kv_set('search:'+token,snapshot)
        cursor=max(0,int(cursor));limit=min(100,max(1,int(limit)))
        result_ids=set(ids)
        return {'items':items,'total':len(ids),'next_cursor':cursor+limit if cursor+limit<len(ids) else None,'search_token':token,'mode':'calendar' if calendar is not None else 'hybrid' if semantic else 'lexical','query':query,'question_intent':is_question(query),'interpretations':meanings,'evidence_signature':digest([4,calendar,sorted((d['id'],d['revision_id'],d['ai_allowed']) for d in self.repo.document_metadata() if d['id'] in result_ids)])}

    def patch_document(self,id,body):
        expected=body.get('expected_version')
        if not isinstance(expected,int):raise AppError('VERSION_REQUIRED',status=422)
        self.document(id);changes={k:v for k,v in body.items() if k in {'title','ai_allowed'}}
        if 'title' in changes:changes['title']=safe_title(changes['title'])
        if 'ai_allowed' in changes and not isinstance(changes['ai_allowed'],bool):raise AppError('INVALID_POLICY',status=422)
        with self.repo.transaction() as tx:
            d=tx.update('documents',id,changes,expected);tx.emit('document.changed',id,version=d['version'])
            return self.public_document(d)

    def trash(self,id,expected,restore=False):
        with self.repo.transaction() as tx:
            d=tx.get('documents',id,lock=True)
            if not d:raise AppError('NOT_FOUND',status=404)
            if not isinstance(expected,int):raise AppError('VERSION_REQUIRED',status=422)
            if restore and any(j['stage']=='PURGE' for j in tx.list('jobs',document_id=id)):raise AppError('PURGE_IN_PROGRESS','영구 삭제가 시작된 자료입니다.',409)
            d=tx.update('documents',id,{'deleted_at':None if restore else self.clock()},expected)
            tx.emit('document.restored' if restore else 'document.trashed',id,version=d['version']);return self.public_document(d)

    def purge(self,id,expected):
        with self.repo.transaction() as tx:
            d=tx.get('documents',id,lock=True)
            if not d or not d['deleted_at']:raise AppError('NOT_IN_TRASH','휴지통 자료만 영구 삭제할 수 있습니다.',409)
            if d['version']!=expected:raise AppError('VERSION_CONFLICT',status=409,current_version=d['version'])
            existing=next((j for j in tx.list('jobs',document_id=id) if j['stage']=='PURGE'),None)
            return existing or self.enqueue(tx,'PURGE',d)

    def topics(self):
        docs=self.repo.document_metadata()
        return {'items':[{**t,'count':sum(t['id'] in d['topic_ids'] for d in docs)} for t in self.repo.list('topics')],'unclassified':sum(not d['topic_ids'] for d in docs),'total':len(docs)}

    def create_topic(self,name):
        if not name.strip() or len(name.strip())>30:raise AppError('INVALID_TOPIC','주제 이름은 1~30자입니다.',422)
        with self.repo.transaction() as tx:
            id=self._topics(tx,[name.strip()])[0];tx.emit('topics.changed');return tx.get('topics',id)

    def assign_topics(self,id,body):
        with self.repo.transaction() as tx:
            ids=list(dict.fromkeys(body.get('topic_ids',[])))
            if not all(tx.get('topics',t) for t in ids):raise AppError('UNKNOWN_TOPIC',status=422)
            d=tx.update('documents',id,{'topic_ids':ids,'manual_topics':True},body['expected_version'])
            self.enqueue(tx,'MAP',d)
            tx.emit('topics.changed',id);return self.public_document(d)

    def regroup_auto_topics(self,apply=False,expected_plan=None):
        """Explicit versioned derived-data migration; manual topics are never changed."""
        plan={'schema_version':1,'policy_version':2,'applied':False,'changes':[]}
        with self.repo.transaction() as tx:
            tx.advisory('regroup-auto-topics:v1')
            topics={t['id']:t['name'] for t in tx.list('topics')}
            for row in tx.list('documents'):
                if row['deleted_at'] or row['manual_topics']:continue
                d=tx.get('documents',row['id'],lock=True)
                if d['deleted_at'] or d['manual_topics']:continue
                before=[topics[id] for id in d['topic_ids'] if id in topics]
                after=representative_topics(before,title=d['title'],text=d['search_text'])
                if not after or before==after:continue
                plan['changes'].append({'id':d['id'],'before_ids':d['topic_ids'],'before_names':before,'after_names':after,'version_before':d['version']})
            if expected_plan is not None and digest(expected_plan)!=digest(plan):
                raise AppError('VERSION_CONFLICT','검토한 분류 계획 이후 자료가 바뀌었습니다. 변경 예정 목록을 다시 확인하세요.',409)
            if apply:
                for change in plan['changes']:
                    updated=tx.update('documents',change['id'],{'topic_ids':self._topics(tx,change['after_names'])},change['version_before'])
                    self.enqueue(tx,'MAP',updated)
                    tx.emit('topics.changed',change['id']);change['version_after']=updated['version']
        plan['applied']=apply
        return plan

    def annotation(self,id):
        a=self.repo.get('annotations',id)
        if not a:raise AppError('NOT_FOUND','메모를 찾을 수 없습니다.',404)
        return a

    def save_annotation(self,body,id=None):
        content=body.get('content','');title=body.get('title','').strip() or content.strip()[:35]
        if not content.strip() or len(content)>250000:raise AppError('INVALID_NOTE','메모 본문은 1~25만 자입니다.',422)
        refs=body.get('source_refs',[])
        with self.repo.transaction() as tx:
            if id:
                if not isinstance(body.get('expected_version'),int):raise AppError('VERSION_REQUIRED','최신 저장 버전이 필요합니다.',422)
                old=tx.get('annotations',id,lock=True)
                if not old:raise AppError('NOT_FOUND',status=404)
                refs=body.get('source_refs',old['source_refs'])
            else:
                key='note:'+body.get('idempotency_key','')
                if key=='note:':raise AppError('IDEMPOTENCY_REQUIRED',status=422)
                tx.advisory(key);prior=tx.get('idempotency',key)
                if prior:
                    if prior['payload_hash']!=digest(body):raise AppError('IDEMPOTENCY_CONFLICT',status=409)
                    return self.annotation(prior['result']['id'])
            for ref in refs:
                if not (rev:=tx.get('revisions',ref.get('revision_id',''))) or rev['document_id']!=ref.get('document_id'):raise AppError('INVALID_SOURCE','참고 원문 버전을 확인하세요.',422)
            data={'title':safe_title(title),'content':content,'source_refs':refs,'updated_at':self.clock()}
            if id:a=tx.update('annotations',id,data,body.get('expected_version'))
            else:
                a=tx.insert('annotations',{'id':self.id_factory(),**data});tx.insert('idempotency',{'id':key,'payload_hash':digest(body),'result':{'id':a['id']}})
            if body.get('document_id'):
                doc_id=body['document_id'];tx.advisory('document-note:'+doc_id)
                if not tx.get('documents',doc_id):raise AppError('NOT_FOUND',status=404)
                prior_note=tx.kv_get('document-note:'+doc_id)
                if prior_note and prior_note!=a['id']:raise AppError('NOTE_EXISTS','원문의 메모가 이미 있습니다.',409,note_id=prior_note)
                tx.kv_set('document-note:'+doc_id,a['id'])
            tx.insert('annotation_versions',{'annotation_id':a['id'],'version':a['version'],'title':a['title'],'content':a['content'],'source_refs':a['source_refs']})
            tx.emit('annotation.changed',version=a['version'],annotation_id=a['id']);return a

    def scope(self,body):
        meaning=None;calendar=None
        if body.get('search_token'):
            search=self.repo.kv_get('search:'+body['search_token'])
            if not search or self.clock()-datetime.fromisoformat(search['created_at'])>timedelta(minutes=30):raise AppError('SCOPE_EXPIRED','검색 범위를 다시 확인하세요.',409)
            meanings=search.get('interpretations',[])
            if meanings:
                meaning=next((m for m in meanings if m['id']==body.get('interpretation_id')),None)
                if not meaning:raise AppError('MEANING_REQUIRED','약어의 문맥을 먼저 선택하세요.',409)
            elif body.get('interpretation_id'):raise AppError('INVALID_MEANING',status=422)
            ids=meaning['document_ids'] if meaning else search['ids']
            calendar=search.get('calendar')
            if calendar is not None and self.repo.kv_get('calendar-state:v1',{'version':1})['version']!=calendar['version']:raise AppError('SOURCE_CHANGED','일정이 바뀌었습니다. 다시 검색하세요.',409)
        else:
            if body.get('interpretation_id'):raise AppError('INVALID_MEANING',status=422)
            ids=body.get('document_ids')
        metadata={d['id']:d for d in self.repo.document_metadata(include_deleted=True)}
        if ids is None:ids=[d['id'] for d in metadata.values() if not d['deleted_at']]
        if not isinstance(ids,list) or len(ids)>50000 or not all(isinstance(id,str) for id in ids):raise AppError('INVALID_SCOPE',status=422)
        ids=list(dict.fromkeys(ids));refs=[];excluded=[]
        for id in ids:
            d=metadata.get(id)
            if not d or d['deleted_at']:excluded.append({'id':id,'reason':'DELETED'});continue
            refs.append({'document_id':id,'revision_id':d['revision_id']})
            if not d['ai_allowed'] or not d['search_text']:excluded.append({'id':id,'reason':'POLICY' if not d['ai_allowed'] else 'NO_CONTENT'})
        if meaning and any(metadata.get(r['document_id'],{}).get('revision_id')!=r['revision_id'] for r in meaning['block_refs']):raise AppError('SOURCE_CHANGED','원문이 바뀌었습니다. 다시 검색해 주세요.',409)
        result={'id':self.id_factory(),'refs':refs,'total':len(refs),'eligible_count':len(refs)-sum(x['reason']!='DELETED' for x in excluded),'excluded':excluded,'expires_at':(self.clock()+timedelta(minutes=30)).isoformat()}
        if meaning:result.update(interpretation={'id':meaning['id'],'label':meaning['label']},block_refs=meaning['block_refs'])
        if calendar is not None:
            result.update(calendar=calendar,block_refs=[{k:e[k] for k in ['document_id','revision_id','block_id']} for e in calendar['items'] if e['document_id'] in ids])
        self.repo.kv_set('scope:'+result['id'],result);return result

    def answer(self,body):
        question=body.get('question','').strip()
        if not question or len(question)>4000:raise AppError('INVALID_QUESTION',status=422)
        scope=self.repo.kv_get('scope:'+body.get('scope_id',''))
        if not scope or datetime.fromisoformat(scope['expires_at'])<self.clock():raise AppError('SCOPE_EXPIRED','질문 범위를 다시 확인하세요.',409)
        if not scope.get('interpretation'):
            concepts=query_concepts(question)
            if len(concepts)==1 and len(concepts[0])==1 and re.fullmatch(r'[a-z]{2,8}',concepts[0][0]):
                refs={r['document_id']:r['revision_id'] for r in scope['refs']};candidates=[]
                ids=list(refs)
                for start in range(0,len(ids),200):
                    candidates.extend(d for d in self.repo.search_evidence(ids[start:start+200]) if d['ai_allowed'] and d['revision_id']==refs[d['id']])
                if interpretations(question,candidates):raise AppError('MEANING_REQUIRED','찾기에서 약어의 문맥을 먼저 선택하세요.',409)
        context=self.context(scope,question)
        if not context:raise AppError('NO_EVIDENCE','질문할 수 있는 근거가 없습니다. 범위를 확인하세요.',409)
        status=self.ai.status()
        if not status.get('granted'):raise AppError('WAITING_AUTH','맥북에서 ChatGPT 구독을 연결하세요.',409)
        if status.get('cost_policy')!='VERIFIED_PLAN_ONLY':raise AppError('COST_POLICY_UNVERIFIED','구독 포함 사용량만 쓰는 조건을 먼저 검증해야 합니다.',409)
        key='answer:'+body.get('client_request_id','')
        if key=='answer:':raise AppError('IDEMPOTENCY_REQUIRED',status=422)
        with self.repo.transaction() as tx:
            tx.advisory(key);prior=tx.kv_get(key)
            if prior:
                if prior['payload_hash']!=digest(body):raise AppError('IDEMPOTENCY_CONFLICT',status=409)
                return tx.kv_get('answer-result:'+prior['id'])
            id=self.id_factory();result={'id':id,'state':'PENDING','question':question,'scope_id':scope['id'],'text':'','citations':[],'created_at':self.clock().isoformat()}
            tx.kv_set('answer-result:'+id,result);tx.kv_set(key,{'id':id,'payload_hash':digest(body)})
            tx.insert('jobs',{'id':id,'stage':'ANSWER','effect_key':'answer:'+id,'payload':{'scope':scope,'question':question}})
            tx.emit('answer.changed',answer_id=id,state='PENDING');return result

    def edit_proposal(self,body):
        content=body.get('content','');start=body.get('selection_start');end=body.get('selection_end');instruction=body.get('instruction','').strip()
        if not isinstance(content,str) or len(content)>250000 or not isinstance(start,int) or not isinstance(end,int) or not 0<=start<end<=len(content.encode('utf-16-le',errors='surrogatepass'))//2 or end-start>12000 or not instruction or len(instruction)>2000:raise AppError('INVALID_SELECTION','편집할 부분과 요청을 확인하세요.',422)
        try:selected=content.encode('utf-16-le')[start*2:end*2].decode('utf-16-le')
        except UnicodeError:raise AppError('INVALID_SELECTION','문자 중간이 아닌 완전한 범위를 선택하세요.',422)
        status=self.ai.status()
        if not status.get('granted'):raise AppError('WAITING_AUTH',status=409)
        if status.get('cost_policy')!='VERIFIED_PLAN_ONLY':raise AppError('COST_POLICY_UNVERIFIED',status=409)
        refs=body.get('source_refs',[])
        for ref in refs:
            d=self.document(ref.get('document_id',''))
            if not d['ai_allowed'] or d['revision_id']!=ref.get('revision_id'):raise AppError('POLICY_BLOCKED',status=409)
        request_key='edit:'+body.get('client_request_id','')
        if request_key=='edit:':raise AppError('IDEMPOTENCY_REQUIRED',status=422)
        with self.repo.transaction() as tx:
            tx.advisory(request_key);prior=tx.kv_get(request_key)
            if prior:
                if prior['hash']!=digest(body):raise AppError('IDEMPOTENCY_CONFLICT',status=409)
                return tx.kv_get('proposal:'+prior['id'])
            id=self.id_factory();value={'id':id,'state':'PENDING','text':'','base_hash':hashlib.sha256(content.encode()).hexdigest(),'selection_start':start,'selection_end':end}
            tx.kv_set('proposal:'+id,value);tx.kv_set(request_key,{'id':id,'hash':digest(body)})
            tx.insert('jobs',{'id':id,'stage':'EDIT','effect_key':'edit:'+id,'payload':{'selected_text':selected,'instruction':instruction,'source_refs':refs}})
            tx.emit('proposal.changed',proposal_id=id);return value

    def calculate(self,body):
        d=self.document(body.get('document_id',''))
        if d['revision_id']!=body.get('revision_id'):raise AppError('VERSION_CONFLICT','원문 버전이 변경되었습니다.',409)
        sheet=body.get('sheet','');area=body.get('range','').strip().upper();operation=body.get('operation','sum')
        def coordinate(value):
            match=re.fullmatch(r'([A-Z]{1,3})([1-9][0-9]{0,6})',value)
            if not match:raise AppError('INVALID_RANGE','A1:B10 형태의 셀 범위를 입력하세요.',422)
            col=0
            for letter in match[1]:col=col*26+ord(letter)-64
            return col,int(match[2])
        pair=area.split(':')
        if len(pair)>2 or operation not in {'sum','average','min','max','count'}:raise AppError('INVALID_CALCULATION',status=422)
        x1,y1=coordinate(pair[0]);x2,y2=coordinate(pair[-1]);total=(x2-x1+1)*(y2-y1+1)
        if x2<x1 or y2<y1 or total>10000:raise AppError('INVALID_RANGE','최대 1만 셀의 올바른 범위를 선택하세요.',422)
        values=[];citations=[]
        for block in d['blocks']:
            loc=block['locator']
            if loc.get('kind')!='cell' or loc.get('sheet')!=sheet:continue
            x,y=coordinate(loc.get('cell_range',''))
            if not x1<=x<=x2 or not y1<=y<=y2:continue
            raw=block.get('value',block['text'])
            if raw is None:continue
            raw=str(raw).strip()
            if len(raw)>80 or not re.fullmatch(r'[+-]?(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)(?:\.[0-9]+)?',raw):continue
            values.append(Decimal(raw.replace(',','')));citations.append({'document_id':d['id'],'revision_id':d['revision_id'],'block_id':block['id'],'locator':loc,'value':raw})
        if not values:raise AppError('NO_NUMERIC_VALUES','범위에 계산 가능한 숫자 또는 저장된 수식 캐시가 없습니다.',422)
        with localcontext() as ctx:
            ctx.prec=100
            value=sum(values,Decimal(0)) if operation=='sum' else sum(values,Decimal(0))/len(values) if operation=='average' else min(values) if operation=='min' else max(values) if operation=='max' else Decimal(len(values))
        return {'operation':operation,'range':area,'sheet':sheet,'result':format(value,'f'),'numeric_count':len(values),'skipped_count':total-len(values),'citations':citations,'method':'decimal_saved_values','warning':'문자·빈 셀·캐시 없는 수식은 제외합니다. 수식을 실행하거나 단위를 변환하지 않습니다.'}

    def context(self,scope,question=''):
        allowed=[];terms=query_terms(question) if question else [];refs=scope['refs']
        calendar=scope.get('calendar')
        if calendar is not None and self.repo.kv_get('calendar-state:v1',{'version':1})['version']!=calendar['version']:raise AppError('SOURCE_CHANGED','일정이 바뀌었습니다. 다시 검색하세요.',409)
        if question and len(refs)>12:
            scope_ids=[ref['document_id'] for ref in refs];filters={'document_ids':scope_ids,'_query_concepts':query_concepts(question)}
            ranked=self.repo.lexical(terms,filters,100);semantic=[]
            if self.embedding.ready:semantic=self.repo.vector_search(self.embedding.encode([question],query=True)[0],{**filters,'_model_revision':self.embedding.revision},100)
            ordered=rrf([[d['id'] for d in ranked],[d['id'] for d in semantic]])[:12]
            by_id={ref['document_id']:ref for ref in refs}
            refs=[by_id[id] for id in ordered] or refs[:12]
        for ref in refs:
            d=self.repo.get('documents',ref['document_id'])
            if not d or d['deleted_at'] or not d['ai_allowed'] or d['revision_id']!=ref['revision_id']:continue
            conflicts=recipe_servings('',d['search_text'])[1] if source_topic(d['title'],d['search_text'])=='레시피' else []
            weights=term_weights(d['blocks'],terms)
            for block in d['blocks']:
                if scope.get('block_refs') is not None and not any(r['document_id']==d['id'] and r['revision_id']==d['revision_id'] and r['block_id']==block['id'] for r in scope['block_refs']):continue
                score=passage_score(block['text'],terms,weights)
                evidence=evidence_excerpt(block['text'],terms,weights=weights) if score else block['text'][:4000]
                if conflicts:evidence=conflicts[0]['message']+'\n원문: '+evidence
                if calendar is not None:
                    events=[e for e in calendar['items'] if e['document_id']==d['id'] and e['block_id']==block['id']]
                    evidence='검색 기간: '+calendar['start']+' ~ '+calendar['end']+'\n'+'\n'.join(('소유자 확정 일정: ' if e['state']=='saved' else '원문 일정 후보: ')+e['date']+' · '+e['title'] for e in events)+'\n원문: '+evidence
                allowed.append({'id':f"c{len(allowed)+1}",'document_id':d['id'],'revision_id':d['revision_id'],'block_id':block['id'],'locator':block['locator'],'title':d['title'],'text':evidence,'score':score})
        allowed.sort(key=lambda x:-x['score'])
        selected=[];budget=0
        for block in allowed[:8]:
            if budget+len(block['text'])>12000:break
            selected.append(block);budget+=len(block['text'])
        return selected

    def map(self,topic=None,search_token=None):
        docs=self.repo.document_metadata()
        if search_token:
            result=self.repo.kv_get('search:'+search_token)
            if not result:raise AppError('SCOPE_EXPIRED',status=409)
            docs=[d for d in docs if d['id'] in set(result['ids'])]
        total=len(docs);topics=self.topics()['items']
        if topic=='unclassified':docs=[d for d in docs if not d['topic_ids']]
        elif topic:docs=[d for d in docs if topic in d['topic_ids']]
        nodes=[]
        for d in docs[:300]:
            sha=int(digest(d['id'])[:12],16);angle=sha%6283/1000;r=25+(sha%80)
            t=next((t for t in topics if t['id'] in d['topic_ids']),None);center=t['position'] if t else [0,0,0]
            nodes.append({'id':d['id'],'title':d['title'],'topic_ids':d['topic_ids'],'color':t['color'] if t else '#a6b6be','position':[center[0]+math.cos(angle)*r,center[1]+math.sin(angle)*r,center[2]+sha%70-35]})
        ids={n['id'] for n in nodes};relations=[r for r in self.repo.list('relations') if r['from_id'] in ids and r['to_id'] in ids]
        return {'layout_version':1,'total':total,'scope_total':len(docs),'omitted':max(0,len(docs)-len(nodes)),'topics':[{**t,'count':sum(t['id'] in d['topic_ids'] for d in docs)} for t in topics],'unclassified':sum(not d['topic_ids'] for d in docs),'nodes':nodes,'relations':relations[:600]}
