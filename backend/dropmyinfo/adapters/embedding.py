from pathlib import Path
import threading


class LocalEmbedding:
    def __init__(self,path,enabled=True):
        self.path=Path(path);self.revision=(self.path/'REVISION').read_text().strip() if (self.path/'REVISION').exists() else 'unavailable'
        self.ready=bool(enabled and self.revision!='unavailable' and (self.path/'modules.json').exists() and (self.path/'model.safetensors').exists());self.model=None;self.lock=threading.Lock()

    def encode(self,texts,query=False):
        if not self.ready:raise RuntimeError('Local model is not installed')
        with self.lock:
            if self.model is None:
                from sentence_transformers import SentenceTransformer
                self.model=SentenceTransformer(str(self.path),local_files_only=True,device='cpu')
            vectors=self.model.encode([('query: ' if query else 'passage: ')+x for x in texts],normalize_embeddings=True,show_progress_bar=False,batch_size=8)
            if vectors.shape[1]!=384:raise RuntimeError('Embedding dimension mismatch')
            return vectors.tolist()
