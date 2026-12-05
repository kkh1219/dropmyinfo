"""Offline CPU worker: no owner or OAuth secrets mounted."""
import os,time,signal
from pathlib import Path
from urllib.parse import quote
from dropmyinfo.bootstrap.config import secret
from dropmyinfo.adapters.postgres import PostgresRepository
from dropmyinfo.adapters.storage import LocalBlobStore
from dropmyinfo.adapters.artifacts import ArtifactStore,IsolatedParser
from dropmyinfo.adapters.embedding import LocalEmbedding
from dropmyinfo.adapters.ephemeral import EphemeralSecrets
from dropmyinfo.application.library import LibraryService
from dropmyinfo.application.processing import DocumentWorker

class UnavailableAI:
    def status(self):return {'granted':False,'cost_policy':'UNVERIFIED'}

def main():
    password=secret('db_password');url=os.environ.get('DMI_DATABASE_URL') or f"postgresql+psycopg://dropmyinfo:{quote(password,safe='')}@db:5432/dropmyinfo"
    repo=PostgresRepository(url);data=Path(os.environ.get('DMI_DATA_DIR','/data'))
    blobs=LocalBlobStore(data/'originals');embedding=LocalEmbedding(Path(os.environ.get('DMI_MODEL_DIR','/models/e5')))
    library=LibraryService(repo,blobs,embedding,UnavailableAI());worker=DocumentWorker(repo,library,IsolatedParser(),blobs,embedding,ArtifactStore(data/'artifacts'),EphemeralSecrets(repo,secret('internal_key')))
    stopping=False
    def stop(*args):
        nonlocal stopping
        stopping=True
    signal.signal(signal.SIGTERM,stop);signal.signal(signal.SIGINT,stop)
    while not stopping:
        try:
            if not worker.run_once():time.sleep(.8)
        except Exception:time.sleep(2)
    repo.close()
if __name__=='__main__':main()
