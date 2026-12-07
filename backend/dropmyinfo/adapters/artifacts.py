from pathlib import Path
import json
import codecs
import os
import shutil
import tempfile
import subprocess
import sys
from dropmyinfo.adapters.parsers import DocumentParser


class ArtifactStore:
    def __init__(self,root):self.root=Path(root)
    def folder(self,revision):
        from uuid import UUID
        UUID(revision);return self.root/revision
    def write_extraction(self,revision,result):
        target=self.folder(revision);target.mkdir(parents=True,exist_ok=True)
        temp=target/'extraction.tmp';temp.write_text(json.dumps(result,ensure_ascii=False));os.replace(temp,target/'extraction.json')
    def write_snapshot(self,revision,content):
        target=self.folder(revision);target.mkdir(parents=True,exist_ok=True)
        temp=target/'snapshot.tmp';temp.write_bytes(content);os.replace(temp,target/'snapshot.html')
    def delete_revision(self,revision):shutil.rmtree(self.folder(revision),ignore_errors=False) if self.folder(revision).exists() else None
    def preview(self,revision):return self.folder(revision)/'preview.pdf'
    def preview_info(self,source,revision,file_type):
        # Read-only and bounded; originals never become executable HTML/Markdown.
        if file_type in {'TXT','MD','JSON','CSV','TSV'}:
            limit=1024*1024
            with source.open('rb') as stream:raw=stream.read(limit+1)
            truncated=len(raw)>limit;raw=raw[:limit]
            utf16=raw.startswith((codecs.BOM_UTF16_LE,codecs.BOM_UTF16_BE))
            if b'\x00' in raw and not utf16:return {'kind':'unavailable'}
            for encoding in (['utf-16'] if utf16 else ['utf-8-sig','cp949']):
                try:
                    text=codecs.getincrementaldecoder(encoding)().decode(raw,final=not truncated)
                    return {'kind':'text','text':text,'truncated':truncated}
                except UnicodeError:continue
            return {'kind':'unavailable'}
        if file_type in {'PNG','JPG','JPEG','WEBP'}:return {'kind':'image'}
        if file_type=='PDF' or self.preview(revision).is_file():return {'kind':'pdf'}
        return {'kind':'unavailable'}
    def create_preview(self,source,revision,file_type):
        if file_type not in {'DOCX','PPTX','XLSX','DOC','PPT','XLS','ODT','ODS','ODP','RTF'}:return
        folder=self.folder(revision);folder.mkdir(parents=True,exist_ok=True)
        with tempfile.TemporaryDirectory() as tmp:
            src=Path(tmp)/('source.'+file_type.lower());shutil.copyfile(source,src)
            if DocumentParser.convert_office(src,Path(tmp)) and (Path(tmp)/'source.pdf').exists():
                temp=folder/'preview.tmp';shutil.copyfile(Path(tmp)/'source.pdf',temp);os.replace(temp,folder/'preview.pdf')


class IsolatedParser:
    def extract(self,path,file_type,password=None):
        proc=subprocess.run([sys.executable,'-m','dropmyinfo.bootstrap.parse_file',str(path),file_type],input=json.dumps({'password':password}),capture_output=True,text=True,timeout=1250,env={**os.environ,'DMI_PARSE_PROCESS':'1'})
        if proc.returncode: return {'state':'FAILED','blocks':[],'warning':'추출 프로세스가 중단되었습니다. 원문은 보관했습니다.','error_code':'PARSER_STOPPED'}
        return json.loads(proc.stdout)
