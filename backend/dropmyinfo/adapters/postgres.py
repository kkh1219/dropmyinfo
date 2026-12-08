from contextlib import contextmanager
from datetime import datetime,timezone,timedelta
import hashlib
import json
from sqlalchemy import (create_engine,MetaData,Table,Column,String,Integer,BigInteger,Boolean,Text,DateTime,Float,ForeignKey,Index,select,insert,update,delete,text,func,or_,and_,literal,any_,cast,case,exists)
from sqlalchemy.dialects.postgresql import JSONB,ARRAY,insert as pg_insert
from pgvector.sqlalchemy import Vector
from dropmyinfo.domain.rules import AppError

M=MetaData()
def now():return datetime.now(timezone.utc)
def col(name,type_,*args,**kw):return Column(name,type_,*args,**kw)
def entity(name,*columns):
    return Table(name,M,col('id',String,primary_key=True),col('version',Integer,nullable=False,default=1),col('created_at',DateTime(timezone=True),nullable=False,default=now),*columns)

BLOBS=Table('blobs',M,col('sha256',String,primary_key=True),col('size',BigInteger,nullable=False),col('created_at',DateTime(timezone=True),default=now))
DOCS=entity('documents',col('title',String(200),nullable=False),col('file_name',Text,nullable=False),col('mime',String,nullable=False),col('file_type',String,nullable=False),col('source_type',String,nullable=False),col('revision_id',String,nullable=False),col('sha256',String,nullable=False),col('size',BigInteger,nullable=False),col('deleted_at',DateTime(timezone=True)),col('ai_allowed',Boolean,default=True,nullable=False),col('extraction_state',String,default='PENDING'),col('search_state',String,default='PENDING'),col('ai_state',String,default='PENDING'),col('summary',Text,default=''),col('summary_kind',String,default='none'),col('search_text',Text,default=''),col('blocks',JSONB,default=list),col('topic_ids',JSONB,default=list),col('manual_topics',Boolean,default=False),col('url',Text,default=''),col('warning',Text,default=''))
REVISIONS=entity('revisions',col('document_id',String,ForeignKey('documents.id',ondelete='CASCADE'),nullable=False),col('sha256',String,ForeignKey('blobs.sha256'),nullable=False),col('size',BigInteger),col('file_name',Text),col('mime',String),col('file_type',String))
ANNOTATIONS=entity('annotations',col('title',String(200)),col('content',Text),col('source_refs',JSONB,default=list),col('updated_at',DateTime(timezone=True),default=now))
VERSIONS=Table('annotation_versions',M,col('annotation_id',String,ForeignKey('annotations.id',ondelete='CASCADE'),primary_key=True),col('version',Integer,primary_key=True),col('title',Text),col('content',Text),col('source_refs',JSONB),col('created_at',DateTime(timezone=True),default=now))
TOPICS=entity('topics',col('name',String(30),unique=True,nullable=False),col('color',String,default='#81b8a2'),col('position',JSONB,default=list))
RELATIONS=entity('relations',col('from_id',String,ForeignKey('documents.id',ondelete='CASCADE')),col('to_id',String,ForeignKey('documents.id',ondelete='CASCADE')),col('kind',String),col('evidence',JSONB,default=dict))
CHUNKS=Table('chunks',M,col('id',String,primary_key=True),col('document_id',String,ForeignKey('documents.id',ondelete='CASCADE')),col('revision_id',String,ForeignKey('revisions.id',ondelete='CASCADE')),col('text',Text),col('block_ids',JSONB),col('locator',JSONB),col('model_revision',String),col('embedding',Vector(384)))
JOBS=entity('jobs',col('document_id',String),col('revision_id',String),col('stage',String),col('state',String,default='PENDING'),col('effect_key',String,unique=True),col('attempts',Integer,default=0),col('lease_token',String),col('lease_until',DateTime(timezone=True)),col('available_at',DateTime(timezone=True),default=now),col('error_code',String,default=''),col('progress',JSONB,default=dict),col('payload',JSONB,default=dict))
EVENTS=Table('events',M,col('id',BigInteger,primary_key=True,autoincrement=True),col('kind',String),col('document_id',String),col('data',JSONB),col('created_at',DateTime(timezone=True),default=now))
KV=Table('settings_and_operations',M,col('id',String,primary_key=True),col('value',JSONB,nullable=False))
OWNERS=Table('owners',M,col('id',String,primary_key=True),col('password_hash',Text),col('created_at',DateTime(timezone=True),default=now))
SESSIONS=Table('sessions',M,col('id',String,primary_key=True),col('csrf_hash',String),col('expires_at',DateTime(timezone=True)),col('created_at',DateTime(timezone=True),default=now),col('last_seen',DateTime(timezone=True),default=now),col('label',String(120)))
IDEMPOTENCY=Table('idempotency',M,col('id',String,primary_key=True),col('payload_hash',String),col('result',JSONB),col('created_at',DateTime(timezone=True),default=now))
SCHEMA=Table('schema_migrations',M,col('id',Integer,primary_key=True),col('created_at',DateTime(timezone=True),default=now))
TABLES={t.name:t for t in M.tables.values()}
TABLES['kv']=KV
Index('ix_document_text_trgm',DOCS.c.search_text,postgresql_using='gin',postgresql_ops={'search_text':'gin_trgm_ops'})
Index('ix_documents_live_created',DOCS.c.deleted_at,DOCS.c.created_at,DOCS.c.id)
Index('ix_jobs_claim',JOBS.c.state,JOBS.c.stage,JOBS.c.available_at)
Index('ix_chunks_vector',CHUNKS.c.embedding,postgresql_using='hnsw',postgresql_ops={'embedding':'vector_cosine_ops'})


def serial(value):
    if isinstance(value,datetime):return value.isoformat()
    if hasattr(value,'tolist'):return value.tolist()
    if isinstance(value,dict):return {k:serial(v) for k,v in value.items()}
    if isinstance(value,(list,tuple)):return [serial(v) for v in value]
    return value


class PostgresRepository:
    def __init__(self,url,engine=None,conn=None):
        self.engine=engine or create_engine(url,pool_pre_ping=True,pool_size=8,max_overflow=8)
        self.conn=conn

    def initialize(self,testing=False):
        with self.engine.begin() as c:
            c.execute(text("SELECT pg_advisory_xact_lock(782124902)"))
            c.execute(text('CREATE EXTENSION IF NOT EXISTS vector'))
            c.execute(text('CREATE EXTENSION IF NOT EXISTS pg_trgm'))
            if testing:
                # Explicit test DB only. Never reset the running owner's library.
                if c.execute(text('SELECT current_database()')).scalar()!='dropmyinfo_test':raise RuntimeError('Test database name required')
                for t in reversed(M.sorted_tables):c.execute(text(f'DROP TABLE IF EXISTS "{t.name}" CASCADE'))
            SCHEMA.create(c,checkfirst=True)
            versions=c.execute(select(SCHEMA.c.id)).scalars().all()
            if any(x!=1 for x in versions):raise RuntimeError('Unsupported database schema; migration required')
            if not versions:
                M.create_all(c);c.execute(insert(SCHEMA).values(id=1))

    @contextmanager
    def transaction(self):
        if self.conn is not None:
            yield self;return
        with self.engine.begin() as conn:
            conn.execute(text('SELECT pg_advisory_xact_lock_shared(72819501)'))
            yield PostgresRepository('',self.engine,conn)

    @contextmanager
    def connection(self):
        if self.conn is not None:yield self.conn
        else:
            with self.engine.connect() as c:yield c

    @contextmanager
    def maintenance_lock(self,blocking=True):
        # Session lock survives individual transactions, but PostgreSQL releases
        # it when a crashed process loses its connection. It protects the whole
        # backup/restore lifecycle, independently of the snapshot transaction.
        with self.engine.connect() as c:
            acquired=False
            try:
                if blocking:
                    c.execute(text('SELECT pg_advisory_lock(72819502)'));acquired=True
                else:acquired=bool(c.execute(text('SELECT pg_try_advisory_lock(72819502)')).scalar())
                c.commit()
                yield acquired
            finally:
                if acquired:
                    c.execute(text('SELECT pg_advisory_unlock(72819502)'));c.commit()

    def get(self,kind,id,lock=False):
        t=TABLES[kind];key='sha256' if kind=='blobs' else 'id'
        q=select(t).where(t.c[key]==id)
        if lock:q=q.with_for_update()
        with self.connection() as c:
            row=c.execute(q).mappings().first();return serial(dict(row)) if row else None

    def list(self,kind,**filters):
        t=TABLES[kind];q=select(t)
        for k,v in filters.items():
            if k not in t.c:continue
            q=q.where(t.c[k].is_(None) if v is None else t.c[k]==v)
        if 'created_at' in t.c:q=q.order_by(t.c.created_at.desc())
        if 'id' in t.c:q=q.order_by(t.c.id.desc())
        with self.connection() as c:return [serial(dict(r)) for r in c.execute(q).mappings()]

    def insert(self,kind,data):
        t=TABLES[kind];data=self._dates(t,data)
        with self.transaction() as tx:
            return serial(dict(tx.conn.execute(insert(t).values(**data).returning(t)).mappings().one()))

    def update(self,kind,id,changes,expected=None):
        t=TABLES[kind];key='sha256' if kind=='blobs' else 'id';changes=self._dates(t,changes)
        q=update(t).where(t.c[key]==id)
        if expected is not None:q=q.where(t.c.version==expected)
        if 'version' in t.c:changes['version']=t.c.version+1
        with self.transaction() as tx:
            row=tx.conn.execute(q.values(**changes).returning(t)).mappings().first()
            if row:return serial(dict(row))
            current=tx.get(kind,id)
            if not current:raise AppError('NOT_FOUND','자료를 찾을 수 없습니다.',404)
            raise AppError('VERSION_CONFLICT','다른 기기에서 변경했습니다. 내 초안은 유지됩니다.',409,current_version=current.get('version'))

    def remove(self,kind,id):
        t=TABLES[kind];key='sha256' if kind=='blobs' else 'id'
        with self.transaction() as tx:tx.conn.execute(delete(t).where(t.c[key]==id))

    def emit(self,kind,document_id=None,**data):
        with self.transaction() as tx:return tx.conn.execute(insert(EVENTS).values(kind=kind,document_id=document_id,data=serial(data)).returning(EVENTS.c.id)).scalar_one()

    def events(self,after=0,limit=100):
        with self.connection() as c:return [serial(dict(r)) for r in c.execute(select(EVENTS).where(EVENTS.c.id>after).order_by(EVENTS.c.id).limit(limit)).mappings()]

    def kv_get(self,key,default=None):
        row=self.get('kv',key);return row['value'] if row else default

    def kv_get_many(self,keys):
        if not keys:return {}
        with self.connection() as c:
            rows=c.execute(select(KV).where(KV.c.id==any_(cast(list(dict.fromkeys(keys)),ARRAY(String))))).mappings()
            return {row['id']:row['value'] for row in rows}

    def kv_set(self,key,value):
        with self.transaction() as tx:
            tx.conn.execute(pg_insert(KV).values(id=key,value=serial(value)).on_conflict_do_update(index_elements=[KV.c.id],set_={'value':serial(value)}))

    def advisory(self,key):
        if self.conn is None:raise RuntimeError('Lock needs transaction')
        lock=int.from_bytes(hashlib.sha256(key.encode()).digest()[:8],'big',signed=True)
        self.conn.execute(text('SELECT pg_advisory_xact_lock(:key)'),{'key':lock})

    def document_conditions(self,filters):
        cond=[DOCS.c.deleted_at.is_(None)]
        if filters.get('topic'):
            cond.append(DOCS.c.topic_ids==[] if filters['topic']=='unclassified' else DOCS.c.topic_ids.contains([filters['topic']]))
        if filters.get('document_ids') is not None:cond.append(DOCS.c.id==any_(cast(filters['document_ids'],ARRAY(String))))
        if filters.get('source_type'):cond.append(DOCS.c.source_type==filters['source_type'])
        if filters.get('type'):cond.append(DOCS.c.file_type==filters['type'])
        if filters.get('topic_ids'):cond.append(DOCS.c.topic_ids.contains(filters['topic_ids']))
        if filters.get('group'):cond.append(DOCS.c.topic_ids.contains([filters['group']]))
        if filters.get('status'):cond.append(DOCS.c.extraction_state==filters['status'])
        if filters.get('dateFrom'):cond.append(DOCS.c.created_at>=datetime.fromisoformat(filters['dateFrom']).replace(tzinfo=timezone.utc))
        if filters.get('dateTo'):cond.append(DOCS.c.created_at<datetime.fromisoformat(filters['dateTo']).replace(tzinfo=timezone.utc)+timedelta(days=1))
        return cond

    @staticmethod
    def document_projection():
        return [c for c in DOCS.c if c.name not in {'blocks','search_text'}]+[func.substr(DOCS.c.search_text,1,300).label('search_text'),literal([],type_=JSONB).label('blocks')]

    def document_page(self,filters,trash,cursor,limit):
        conditions=self.document_conditions(filters)[1:]+[DOCS.c.deleted_at.is_not(None) if trash else DOCS.c.deleted_at.is_(None)]
        with self.connection() as c:
            total=c.execute(select(func.count()).select_from(DOCS).where(*conditions)).scalar()
            rows=c.execute(select(*self.document_projection()).where(*conditions).order_by(DOCS.c.created_at.desc(),DOCS.c.id).offset(cursor).limit(limit)).mappings()
            return [serial(dict(r)) for r in rows],total

    def rediscovery_candidates(self,cutoff,limit):
        q=select(DOCS.c.id,DOCS.c.title,DOCS.c.created_at,DOCS.c.revision_id,DOCS.c.file_type,DOCS.c.summary,DOCS.c.summary_kind,DOCS.c.ai_allowed).where(DOCS.c.deleted_at.is_(None),DOCS.c.created_at<=cutoff).order_by(DOCS.c.created_at,DOCS.c.id).limit(limit)
        with self.connection() as c:return [serial(dict(row)) for row in c.execute(q).mappings()]

    def document_metadata(self,include_deleted=False):
        q=select(DOCS.c.id,DOCS.c.revision_id,DOCS.c.version,DOCS.c.title,DOCS.c.file_type,DOCS.c.created_at,DOCS.c.deleted_at,DOCS.c.ai_allowed,DOCS.c.topic_ids,func.substr(DOCS.c.search_text,1,1).label('search_text')).order_by(DOCS.c.created_at.desc(),DOCS.c.id)
        if not include_deleted:q=q.where(DOCS.c.deleted_at.is_(None))
        with self.connection() as c:return [serial(dict(r)) for r in c.execute(q).mappings()]

    def latest_event_id(self):
        with self.connection() as c:return c.execute(select(func.max(EVENTS.c.id))).scalar() or 0

    def _lexical_query(self,terms,filters,columns):
        hay=func.lower(DOCS.c.title+' '+DOCS.c.search_text)
        groups=filters.get('_query_concepts') or [[term] for term in terms if term]
        matches=[]
        for group in groups:
            body=or_(*(hay.contains(term.casefold(),autoescape=True) for term in group))
            topic=exists(select(TOPICS.c.id).where(DOCS.c.topic_ids.contains(func.jsonb_build_array(TOPICS.c.id)),or_(*(func.lower(TOPICS.c.name).contains(term.casefold(),autoescape=True) for term in group))))
            matches.append(or_(body,topic))
        coverage=sum((case((match,1),else_=0) for match in matches),literal(0))
        sim=func.similarity(DOCS.c.title,' '.join(terms))
        q=select(*columns).where(*self.document_conditions(filters))
        q=q.where(coverage>=max(1,(len(matches)*3+4)//5))
        return q.order_by(coverage.desc(),sim.desc(),DOCS.c.created_at.desc(),DOCS.c.id)

    def lexical_ids(self,terms,filters):
        # Complete ordered IDs only; full bodies are loaded for the visible page.
        with self.connection() as c:return list(c.execute(self._lexical_query(terms,filters,[DOCS.c.id])).scalars())

    def search_evidence(self,ids):
        if not ids:return []
        with self.connection() as c:return [serial(dict(r)) for r in c.execute(select(DOCS).where(DOCS.c.id.in_(ids),DOCS.c.deleted_at.is_(None))).mappings()]

    def lexical(self,terms,filters,limit=100):
        q=self._lexical_query(terms,filters,self.document_projection()).limit(limit)
        with self.connection() as c:return [serial(dict(r)) for r in c.execute(q).mappings()]

    def vector_search(self,vector,filters,limit=100):
        distance=CHUNKS.c.embedding.cosine_distance(vector)
        q=select(*self.document_projection(),CHUNKS.c.text.label('_match_text'),CHUNKS.c.block_ids.label('_match_block_ids'),CHUNKS.c.locator.label('_match_locator'),distance.label('_distance'),func.row_number().over(partition_by=DOCS.c.id,order_by=(distance,CHUNKS.c.id)).label('_rank')).join(CHUNKS,CHUNKS.c.document_id==DOCS.c.id).where(*self.document_conditions(filters),CHUNKS.c.embedding.is_not(None),CHUNKS.c.revision_id==DOCS.c.revision_id)
        if filters.get('_model_revision'):q=q.where(CHUNKS.c.model_revision==filters['_model_revision'])
        best=q.subquery()
        # E5 scores are not probabilities. This conservative cutoff is tested
        # against Korean positives/negatives; exact text/topic matches remain available.
        q=select(best).where(best.c._rank==1,best.c._distance<=.12).order_by(best.c._distance,best.c.id).limit(limit)
        with self.connection() as c:return [serial(dict(r)) for r in c.execute(q).mappings()]

    def chunks(self,id):
        with self.connection() as c:return [serial(dict(r)) for r in c.execute(select(CHUNKS).where(CHUNKS.c.document_id==id)).mappings()]

    def replace_chunks(self,id,chunks):
        with self.transaction() as tx:
            tx.conn.execute(delete(CHUNKS).where(CHUNKS.c.document_id==id))
            if chunks:tx.conn.execute(insert(CHUNKS),chunks)

    def claim(self,stages,token):
        with self.transaction() as tx:
            q=select(JOBS).where(JOBS.c.stage.in_(stages),JOBS.c.available_at<=now(),or_(JOBS.c.state=='PENDING',and_(JOBS.c.state=='RUNNING',JOBS.c.lease_until<now()))).order_by(JOBS.c.created_at).with_for_update(skip_locked=True).limit(1)
            row=tx.conn.execute(q).mappings().first()
            if not row:return None
            return tx.update('jobs',row['id'],{'state':'RUNNING','lease_token':token,'lease_until':now()+timedelta(seconds=60),'attempts':row['attempts']+1})

    def heartbeat(self,id,token):
        with self.transaction() as tx:
            return tx.conn.execute(update(JOBS).where(JOBS.c.id==id,JOBS.c.lease_token==token,JOBS.c.state=='RUNNING').values(lease_until=now()+timedelta(seconds=60))).rowcount==1

    def has_blob_references(self,sha):
        with self.connection() as c:return c.execute(select(func.count()).select_from(REVISIONS).where(REVISIONS.c.sha256==sha)).scalar()>0

    def snapshot(self):
        # Called under a shared maintenance lock after workers are drained.
        names=['blobs','documents','revisions','annotations','annotation_versions','topics','relations','chunks','jobs','events','idempotency','settings_and_operations']
        result={}
        with self.connection() as c:
            for name in names:
                rows=c.execute(select(TABLES[name])).mappings()
                result[name]=[serial({k:(v.tolist() if hasattr(v,'tolist') else v) for k,v in row.items()}) for row in rows]
        result['jobs']=[j for j in result['jobs'] if j['stage'] not in {'BACKUP','RESTORE'}]
        result['settings_and_operations']=[row for row in result['settings_and_operations'] if row['id'] in {'settings','experiment-settings','calendar-state:v1','ai-options:v1'} or row['id'].startswith(('answer-result:','document-note:','summary-checkpoint:v1:','summary-report:v1:','url-extraction-history:v1:','url-extractor:v1:'))]
        return result

    def validate_snapshot(self,snapshot):
        from uuid import uuid4
        schema='check_'+uuid4().hex
        with self.engine.begin() as conn:
            conn.execute(text(f'CREATE SCHEMA "{schema}"'))
            conn.execute(text(f'SET LOCAL search_path TO "{schema}", public'))
            M.create_all(conn,checkfirst=False)
            self._load_snapshot(conn,snapshot)
            conn.execute(text(f'DROP SCHEMA "{schema}" CASCADE'))

    def activate_snapshot(self,snapshot):
        names=list(snapshot)
        allowed={'blobs','documents','revisions','annotations','annotation_versions','topics','relations','chunks','jobs','events','idempotency','settings_and_operations'}
        if set(names)!=allowed:raise AppError('INVALID_BACKUP',status=422)
        with self.engine.begin() as conn:
            conn.execute(text('SELECT pg_advisory_xact_lock(72819501)'))
            conn.execute(text('TRUNCATE '+','.join('"'+name+'"' for name in names)+' RESTART IDENTITY'))
            self._load_snapshot(conn,snapshot)
            conn.execute(delete(SESSIONS))
            maximum=conn.execute(select(func.max(EVENTS.c.id))).scalar() or 1
            conn.execute(text("SELECT setval(pg_get_serial_sequence('events','id'),:maximum,true)"),{'maximum':maximum})

    def _load_snapshot(self,conn,snapshot):
        names=['blobs','documents','revisions','annotations','annotation_versions','topics','relations','chunks','jobs','events','idempotency','settings_and_operations']
        if set(snapshot)!=set(names):raise AppError('INVALID_BACKUP',status=422)
        for name in names:
            table=TABLES[name];rows=snapshot[name]
            if not isinstance(rows,list) or len(rows)>1000000:raise AppError('INVALID_BACKUP',status=422)
            for start in range(0,len(rows),500):
                batch=[]
                for row in rows[start:start+500]:
                    if not isinstance(row,dict) or set(row)-set(table.c.keys()):raise AppError('INVALID_BACKUP',status=422)
                    row=self._dates(table,row)
                    if name=='jobs' and row.get('state')=='RUNNING':row={**row,'state':'PENDING','lease_token':None,'lease_until':None}
                    batch.append(row)
                if batch:conn.execute(insert(table),batch)

    @staticmethod
    def _dates(table,data):
        data=dict(data)
        for k,v in data.items():
            if k in table.c and isinstance(table.c[k].type,DateTime) and isinstance(v,str):data[k]=datetime.fromisoformat(v)
        return data

    def close(self):self.engine.dispose()
