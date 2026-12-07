from datetime import datetime,timezone,timedelta
from uuid import uuid4
import hashlib
import json
import threading
from dropmyinfo.domain.rules import AppError,classify_topics


class DocumentWorker:
    def __init__(self,repo,library,parser,blobs,embedding,artifacts,secrets=None):
        self.repo,self.library,self.parser,self.blobs,self.embedding,self.artifacts=repo,library,parser,blobs,embedding,artifacts
        self.secrets=secrets

    def run_once(self):
        if self.repo.kv_get('maintenance',False) or self.library.settings()['paused']:return False
        token=str(uuid4());job=self.repo.claim(['EXTRACT','INDEX','MAP','ARTIFACT_PURGE'],token)
        if not job:return False
        done=threading.Event()
        def heartbeat():
            while not done.wait(15):
                if not self.repo.heartbeat(job['id'],token):break
        thread=threading.Thread(target=heartbeat,daemon=True);thread.start()
        try:
            if job['stage']=='ARTIFACT_PURGE':
                for revision in job['payload']['revisions']:self.artifacts.delete_revision(revision)
                with self.repo.transaction() as tx:
                    self._assert_lease(tx,job,token);tx.update('jobs',job['id'],{'state':'READY','lease_token':None,'lease_until':None})
                    parent=job['payload'].get('parent')
                    if parent and tx.get('jobs',parent):tx.update('jobs',parent,{'state':'PENDING'})
                return True
            d=self.repo.get('documents',job['document_id'])
            if not d or d['deleted_at'] or d['revision_id']!=job['revision_id']:
                with self.repo.transaction() as tx:tx.update('jobs',job['id'],{'state':'CANCELLED','lease_until':None})
                return True
            if job['stage']=='EXTRACT':
                password=self.secrets.take(job['payload'].get('password_ticket')) if self.secrets else None
                result=self.parser.extract(self.blobs.path(d['sha256']),d['file_type'],password)
                password=None
                with self.repo.transaction() as tx:self._assert_document(tx,d,job,token)
                self.artifacts.write_extraction(d['revision_id'],result)
                if result['blocks']:
                    try:self.artifacts.create_preview(self.blobs.path(d['sha256']),d['revision_id'],d['file_type'])
                    except Exception:pass # Preview failure never loses source/text.
                content='\n\n'.join(b['text'] for b in result['blocks'])
                with self.repo.transaction() as tx:
                    self._assert_document(tx,d,job,token)
                    changes={'extraction_state':result['state'],'blocks':result['blocks'],'search_text':content,'warning':result['warning'],'search_state':'LEXICAL_READY' if content else 'PENDING','summary':content[:240],'summary_kind':'excerpt' if content else 'none'}
                    if not d['manual_topics']:changes['topic_ids']=self.library._topics(tx,classify_topics(d['title']+' '+content[:5000]))
                    d=tx.update('documents',d['id'],changes)
                    if content:self.library.enqueue(tx,'INDEX',d)
                    tx.update('jobs',job['id'],{'state':result['state'],'error_code':result['error_code'],'lease_token':None,'lease_until':None});tx.emit('document.processed',d['id'],stage='extract',state=result['state'])
            elif job['stage']=='INDEX':
                self.artifacts.write_extraction(d['revision_id'],{'state':d['extraction_state'],'blocks':d['blocks'],'warning':d['warning'],'error_code':''})
                pieces=[]
                for block in d['blocks']:
                    value=block['text']
                    for start in range(0,len(value),1200):
                        piece=value[max(0,start-150):start+1200]
                        pieces.append({'id':hashlib.sha256((d['revision_id']+block['id']+str(start)).encode()).hexdigest(),'document_id':d['id'],'revision_id':d['revision_id'],'text':piece,'block_ids':[block['id']],'locator':block['locator'],'model_revision':self.embedding.revision,'embedding':None})
                if self.embedding.ready and pieces:
                    vectors=self.embedding.encode([p['text'] for p in pieces])
                    for p,v in zip(pieces,vectors):p['embedding']=v
                with self.repo.transaction() as tx:
                    self._assert_document(tx,d,job,token);tx.replace_chunks(d['id'],pieces)
                    d=tx.update('documents',d['id'],{'search_state':'HYBRID_READY' if self.embedding.ready else 'LEXICAL_READY'})
                    tx.update('jobs',job['id'],{'state':'READY','lease_token':None,'lease_until':None});self.library.enqueue(tx,'MAP',d)
                    if d['ai_allowed'] and not job['payload'].get('skip_auto_ai'):self.library.enqueue(tx,'SUMMARY',d)
                    tx.emit('document.indexed',d['id'],state=d['search_state'])
            elif job['stage']=='MAP':
                with self.repo.transaction() as tx:
                    self._assert_document(tx,d,job,token)
                    d=tx.get('documents',d['id'],lock=True)
                    documents={row['id']:row for row in tx.list('documents')}
                    for relation in tx.list('relations'):
                        if relation['kind']!='same_topic' or d['id'] not in {relation['from_id'],relation['to_id']}:continue
                        left=documents.get(relation['from_id']);right=documents.get(relation['to_id'])
                        shared=set(left['topic_ids'])&set(right['topic_ids']) if left and right and not left['deleted_at'] and not right['deleted_at'] else set()
                        if not shared:tx.remove('relations',relation['id'])
                        else:tx.update('relations',relation['id'],{'evidence':{**relation['evidence'],'topic_ids':sorted(shared),'source_revision':left['revision_id'],'target_revision':right['revision_id']}})
                    existing={(r['from_id'],r['to_id'],r['kind']) for r in tx.list('relations')}
                    for other in documents.values():
                        if other['id']==d['id'] or other['deleted_at']:continue
                        shared=set(d['topic_ids'])&set(other['topic_ids'])
                        direct=other['title'] in d['search_text'] and len(other['title'])>3
                        kind='direct_reference' if direct else 'same_topic'
                        if (direct or shared) and (d['id'],other['id'],kind) not in existing:
                            tx.insert('relations',{'id':str(uuid4()),'from_id':d['id'],'to_id':other['id'],'kind':kind,'evidence':{'source_revision':d['revision_id'],'target_revision':other['revision_id'],'topic_ids':list(shared),'text':other['title'] if direct else ''}})
                    tx.update('jobs',job['id'],{'state':'READY','lease_token':None,'lease_until':None});tx.emit('map.changed',d['id'])
            return True
        except AppError as e:
            if e.code=='STALE_JOB' and job.get('revision_id') and (not (current_doc:=self.repo.get('documents',job['document_id'])) or current_doc['deleted_at']):
                self.artifacts.delete_revision(job['revision_id'])
            with self.repo.transaction() as tx:
                current=tx.get('jobs',job['id'])
                if current and current['lease_token']==token:tx.update('jobs',job['id'],{'state':'CANCELLED' if e.code in {'STALE_JOB','NOT_FOUND'} else 'FAILED','error_code':e.code,'lease_until':None})
            return True
        except Exception as e:
            with self.repo.transaction() as tx:
                current=tx.get('jobs',job['id'])
                if current and current['lease_token']==token:
                    retry=job['attempts']<3
                    tx.update('jobs',job['id'],{'state':'PENDING' if retry else 'FAILED','error_code':type(e).__name__[:80],'available_at':datetime.now(timezone.utc)+timedelta(seconds=[2,10,30][min(job['attempts']-1,2)]),'lease_until':None,'lease_token':None})
            return True
        finally:done.set();thread.join(timeout=.1)

    @staticmethod
    def _assert_lease(tx,job,token):
        current=tx.get('jobs',job['id'],lock=True)
        if not current or current['lease_token']!=token or current['state']!='RUNNING':raise AppError('STALE_JOB',status=409)

    def _assert_document(self,tx,d,job,token):
        self._assert_lease(tx,job,token);current=tx.get('documents',d['id'],lock=True)
        if not current or current['deleted_at'] or current['revision_id']!=job['revision_id']:raise AppError('STALE_JOB',status=409)
