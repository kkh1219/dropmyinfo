from pathlib import Path
import hashlib
import os
import tempfile
from dropmyinfo.domain.rules import AppError


class LocalBlobStore:
    def __init__(self,root:Path):
        self.root=root;self.root.mkdir(parents=True,exist_ok=True)
        (root/'tmp').mkdir(exist_ok=True)

    def path(self,sha):
        if len(sha)!=64 or any(c not in '0123456789abcdef' for c in sha):raise AppError('INVALID_BLOB',status=422)
        return self.root/sha[:2]/sha

    def stage(self,stream,limit):
        fd,name=tempfile.mkstemp(dir=self.root/'tmp');h=hashlib.sha256();size=0
        try:
            with os.fdopen(fd,'wb') as out:
                while block:=stream.read(1024*1024):
                    size+=len(block)
                    if size>limit:raise AppError('FILE_TOO_LARGE','파일 크기 제한을 초과했습니다.',413)
                    h.update(block);out.write(block)
                out.flush();os.fsync(out.fileno())
            return h.hexdigest(),size,Path(name)
        except BaseException:
            Path(name).unlink(missing_ok=True);raise

    def finalize(self,sha,temp):
        target=self.path(sha);target.parent.mkdir(parents=True,exist_ok=True)
        if target.exists():
            with target.open('rb') as stream:
                if hashlib.file_digest(stream,'sha256').hexdigest()!=sha:raise AppError('INTEGRITY_ERROR','보관된 원본의 무결성을 확인하지 못했습니다.',503)
            temp.unlink(missing_ok=True)
        else:
            os.replace(temp,target)
            fd=os.open(target.parent,os.O_RDONLY)
            try:os.fsync(fd)
            finally:os.close(fd)

    def delete(self,sha):self.path(sha).unlink(missing_ok=True)
