import json, hashlib, threading
from types import SimpleNamespace
from sqlalchemy import text
from dropmyinfo.bootstrap.config import Config
from dropmyinfo.adapters.postgres import PostgresRepository
from dropmyinfo.adapters.auth import ChatGPTGateway, Vault
from dropmyinfo.domain.ai_options import KEY, read_options
cfg=Config.from_env();repo=PostgresRepository(cfg.database_url)
reader=SimpleNamespace(vault=Vault(cfg.secrets_dir,cfg.encryption_key),repo=repo,generation_lock=threading.Lock(),options=lambda:read_options(repo.kv_get(KEY)))
status=ChatGPTGateway.status(reader)
with repo.connection() as conn:
 docs=conn.execute(text('select id,revision_id,sha256 from documents order by id')).mappings().all()
 notes=conn.execute(text('select id,version,title,content,source_refs from annotations order by id')).mappings().all()
 hashes=[]
 for d in docs:
  path=cfg.data_dir/'originals'/d['sha256'][:2]/d['sha256']
  hashes.append(hashlib.sha256(path.read_bytes()).hexdigest()==d['sha256'])
 result={'document_count':len(docs),'original_hashes_valid':all(hashes),'documents_fingerprint':hashlib.sha256(json.dumps([dict(d) for d in docs],sort_keys=True).encode()).hexdigest(),'notes_fingerprint':hashlib.sha256(json.dumps([dict(n) for n in notes],sort_keys=True,default=str).encode()).hexdigest(),'ai':{k:status[k] for k in ['state','cost_policy','model','daily_requests_used','options']}}
print(json.dumps(result,ensure_ascii=False))
