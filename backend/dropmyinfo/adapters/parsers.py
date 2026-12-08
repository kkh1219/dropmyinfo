from pathlib import Path
from urllib.parse import urlsplit,urljoin
from io import StringIO
import codecs
import csv
import http.client
import ipaddress
import json
import os
import re
import shutil
import socket
import ssl
import struct
import subprocess
import tempfile
import zipfile
import zlib
import xml.etree.ElementTree as ET
from dropmyinfo.domain.rules import AppError


def public_address(address):
    try:
        ip=ipaddress.ip_address(address)
        return ip.is_global and not ip.is_multicast and not ip.is_reserved
    except ValueError:return False


class PublicUrlCollector:
    """Resolve and pin the socket destination for each redirect; never send cookies."""
    def fetch(self,url):
        for _ in range(5):
            u=urlsplit(url)
            if u.scheme not in {'http','https'} or not u.hostname or u.username or u.password:raise AppError('URL_BLOCKED',status=422)
            port=u.port or (443 if u.scheme=='https' else 80)
            if port not in {80,443}:raise AppError('URL_BLOCKED','표준 웹 포트만 수집합니다.',422)
            addresses={r[4][0] for r in socket.getaddrinfo(u.hostname,port,type=socket.SOCK_STREAM)}
            if not addresses or not all(public_address(ip) for ip in addresses):raise AppError('URL_BLOCKED','내부 네트워크 주소는 수집하지 않습니다.',422)
            ip=sorted(addresses)[0]
            if u.scheme=='https':
                conn=http.client.HTTPSConnection(u.hostname,port,timeout=10,context=ssl.create_default_context())
            else:conn=http.client.HTTPConnection(u.hostname,port,timeout=10)
            # http.client still uses the original hostname for Host and TLS SNI.
            conn._create_connection=lambda address,timeout=10,source_address=None,**kw:socket.create_connection((ip,port),timeout,source_address)
            try:
                conn.request('GET',(u.path or '/')+('?' + u.query if u.query else ''),headers={'User-Agent':'dropmyinfo/0.1 personal-archive','Accept':'text/html,text/plain','Accept-Encoding':'identity'})
                response=conn.getresponse()
                if response.status in {301,302,303,307,308}:
                    location=response.getheader('Location')
                    if not location:raise AppError('URL_UNAVAILABLE',status=422)
                    url=urljoin(url,location);continue
                if response.status!=200:raise AppError('URL_UNAVAILABLE',f'사이트 응답 {response.status}. 링크는 보관했습니다.',422)
                mime=response.getheader('Content-Type','').lower()
                if not any(t in mime for t in ['text/html','text/plain','application/xhtml+xml']):raise AppError('URL_UNSUPPORTED','본문 수집이 지원되지 않는 링크입니다.',422)
                raw=response.read(5*1024**2+1)
                if len(raw)>5*1024**2:raise AppError('URL_TOO_LARGE',status=413)
                charset=re.search(r'charset=([\w-]+)',mime)
                content=raw.decode(charset.group(1) if charset else 'utf-8',errors='replace')
                from dropmyinfo.adapters.web_content import extract_page
                return extract_page(content,url,u.hostname,mime)
            finally:conn.close()
        raise AppError('TOO_MANY_REDIRECTS',status=422)


class DocumentParser:
    def __init__(self,max_unpacked=256*1024**2,max_chars=4_000_000,ocr_model_dir='/opt/dropmyinfo-ocr'):
        self.max_unpacked=max_unpacked;self.max_chars=max_chars;self.ocr_model_dir=Path(ocr_model_dir)

    def _ocr_metadata(self):
        return {'ocr_policy_version':2,'ocr_model':'tessdata_best@e12c65a' if all((self.ocr_model_dir/(lang+'.traineddata')).is_file() for lang in ['kor','eng']) else 'system'}

    def extract(self,path,file_type,password=None):
        path=Path(path);file_type=file_type.upper();blocks=[];warnings=[];partial=False;used_chars=0
        def add(text,locator,kind='paragraph',**extra):
            nonlocal partial
            if not str(text).strip():return
            nonlocal used_chars
            used=used_chars
            used_chars+=len(text)
            if used>=self.max_chars:partial=True;return
            text=str(text)
            if used+len(text)>self.max_chars:text=text[:self.max_chars-used];partial=True
            blocks.append({'id':f'b{len(blocks)+1}','text':text,'locator':locator,'kind':kind,**extra})
        try:
            if file_type in {'DOCX','XLSX','PPTX','HWPX'}:
                with zipfile.ZipFile(path) as z:
                    infos=z.infolist()
                    if len(infos)>20000 or sum(x.file_size for x in infos)>self.max_unpacked:raise AppError('ARCHIVE_LIMIT')
                    if any(x.file_size>self.max_unpacked or x.filename.startswith('/') or '..' in Path(x.filename).parts for x in infos):raise AppError('ARCHIVE_LIMIT')
            if file_type in {'TXT','MD','JSON','CSV','TSV'}:
                raw=path.read_bytes()
                if b'\x00' in raw and not raw.startswith((codecs.BOM_UTF16_LE,codecs.BOM_UTF16_BE)):raise AppError('ENCODING_ERROR')
                content=None
                for encoding in ['utf-8-sig','utf-16' if raw.startswith((codecs.BOM_UTF16_LE,codecs.BOM_UTF16_BE)) else 'cp949']:
                    try:content=raw.decode(encoding);break
                    except UnicodeError:continue
                if content is None:raise AppError('ENCODING_ERROR')
                if file_type in {'CSV','TSV'}:
                    from openpyxl.utils import get_column_letter
                    for ri,row in enumerate(csv.reader(StringIO(content),delimiter='\t' if file_type=='TSV' else ','),1):
                        for ci,value in enumerate(row,1):
                            add(value,{'kind':'cell','sheet':'표','cell_range':f'{get_column_letter(ci)}{ri}'},'cell',value=value)
                        if len(blocks)>100000:partial=True;break
                else:
                    for i,p in enumerate(re.split(r'\n\s*\n',content),1):add(p,{'kind':'paragraph','paragraph_id':f'p{i}'})
            elif file_type=='DOCX':
                from docx import Document
                from docx.text.paragraph import Paragraph
                d=Document(path)
                for i,item in enumerate(d.iter_inner_content(),1):
                    if isinstance(item,Paragraph):add(item.text,{'kind':'paragraph','paragraph_id':f'p{i}'})
                    else:
                        for ri,row in enumerate(item.rows,1):
                            for ci,cell in enumerate(row.cells,1):add(cell.text,{'kind':'table_cell','paragraph_id':f't{i}','cell_range':f'R{ri}C{ci}'},'cell')
            elif file_type=='PPTX':
                from pptx import Presentation
                for i,slide in enumerate(Presentation(path).slides,1):
                    for shape in slide.shapes:
                        if shape.has_text_frame:add(shape.text,{'kind':'slide','slide':i},'slide')
                        elif shape.has_table:
                            for ri,row in enumerate(shape.table.rows,1):
                                for ci,cell in enumerate(row.cells,1):add(cell.text,{'kind':'slide','slide':i,'cell_range':f'R{ri}C{ci}'},'cell')
            elif file_type=='XLSX':
                import openpyxl
                # Blob paths are SHA-256 names without an .xlsx extension.
                # File objects preserve ZIP validation without filename rejection.
                with path.open('rb') as formula_stream,path.open('rb') as value_stream:
                    formulas=openpyxl.load_workbook(formula_stream,data_only=False,read_only=True,keep_links=False)
                    values=openpyxl.load_workbook(value_stream,data_only=True,read_only=True,keep_links=False)
                    try:
                        for sheet in formulas:
                            cached=values[sheet.title]
                            for row,cached_row in zip(sheet.iter_rows(),cached.iter_rows()):
                                for cell,cached_cell in zip(row,cached_row):
                                    if cell.value is None:continue
                                    formula=str(cell.value) if cell.data_type=='f' else None
                                    value=cached_cell.value if formula else cell.value
                                    add(str(value) if value is not None else '[수식 캐시 없음] '+formula,{'kind':'cell','sheet':sheet.title,'cell_range':cell.coordinate},'cell',value=str(value) if value is not None else None,formula=formula)
                                if len(blocks)>100000:partial=True;break
                    finally:formulas.close();values.close()
            elif file_type=='HWPX':
                with zipfile.ZipFile(path) as z:
                    for name in sorted(x for x in z.namelist() if re.fullmatch(r'Contents/section\d+\.xml',x)):
                        xml=z.read(name)
                        if b'<!DOCTYPE' in xml or b'<!ENTITY' in xml:raise AppError('UNSAFE_XML')
                        root=ET.fromstring(xml)
                        for i,p in enumerate((e for e in root.iter() if e.tag.rsplit('}',1)[-1]=='p'),1):
                            value=''.join((e.text or '') for e in p.iter() if e.tag.rsplit('}',1)[-1]=='t')
                            add(value,{'kind':'paragraph','paragraph_id':f'{name}:p{i}'})
            elif file_type=='HWP':
                import olefile
                with olefile.OleFileIO(path) as ole:
                    header=ole.openstream('FileHeader').read()
                    if not header.startswith(b'HWP Document File'):raise AppError('UNSUPPORTED_HWP')
                    flags=int.from_bytes(header[36:40],'little')
                    if flags&2:return {'state':'LOCKED','blocks':[],'warning':'암호가 설정된 HWP입니다. 원문은 보관했습니다.','error_code':'LOCKED'}
                    for name in sorted(x for x in ole.listdir() if x[0]=='BodyText' and x[-1].startswith('Section')):
                        raw=ole.openstream(name).read()
                        if flags&1:
                            obj=zlib.decompressobj(-15);raw=obj.decompress(raw,self.max_unpacked+1)
                            if len(raw)>self.max_unpacked or obj.unconsumed_tail:raise AppError('ARCHIVE_LIMIT')
                        offset=0
                        while offset+4<=len(raw):
                            record=int.from_bytes(raw[offset:offset+4],'little');offset+=4;tag=record&1023;length=record>>20
                            if length==4095:length=int.from_bytes(raw[offset:offset+4],'little');offset+=4
                            if offset+length>len(raw):raise AppError('CORRUPT_HWP')
                            if tag==67:
                                value=raw[offset:offset+length].decode('utf-16le',errors='replace');value=re.sub(r'[\x00-\x08\x0b-\x1f]','',value)
                                add(value,{'kind':'paragraph','paragraph_id':f'{name[-1]}:{offset}'})
                            offset+=length
                partial=True;warnings.append('HWP의 기본 문단을 추출했습니다. 표·도형·레이아웃은 원문에서 확인하세요.')
            elif file_type=='PDF':
                from pypdf import PdfReader
                reader=PdfReader(path)
                if reader.is_encrypted and (not password or not reader.decrypt(password)):return {'state':'LOCKED','blocks':[],'warning':'암호가 설정된 PDF입니다.','error_code':'LOCKED'}
                for i,page in enumerate(reader.pages[:10000],1):
                    content=page.extract_text() or '';ocr=False
                    if len(content.strip())<15:
                        ocr=True
                        content=self._ocr_pdf(path,i,password)
                        if not content:partial=True;warnings.append(f'{i}쪽 OCR 미완료')
                        else:warnings.append('OCR로 추출한 본문이 있습니다. 숫자·영문 용어는 원본과 대조하세요.')
                    add(content,{'kind':'page','page':i},'page',**(self._ocr_metadata() if ocr else {}))
                if len(reader.pages)>10000:partial=True;warnings.append('1만 쪽 초과 범위 미추출')
            elif file_type in {'PNG','JPG','JPEG','WEBP','GIF','TIFF','BMP','HEIC'}:
                from PIL import Image,ImageOps
                with Image.open(path) as image:
                    if image.width*image.height>60_000_000:raise AppError('IMAGE_LIMIT')
                    with tempfile.TemporaryDirectory() as tmp:
                        clean=Path(tmp)/'page.png';ImageOps.exif_transpose(image).convert('RGB').save(clean)
                        content=self._ocr(clean);add(content,{'kind':'image','bbox':[0,0,image.width,image.height]},'ocr',**self._ocr_metadata())
                        if not content:partial=True;warnings.append('OCR 결과가 없습니다. 원문 이미지는 보관했습니다.')
                        else:warnings.append('OCR로 추출한 본문입니다. 숫자·영문 용어는 원본과 대조하세요.')
            elif file_type in {'DOC','XLS','PPT','ODT','ODS','ODP','RTF'}:
                convert={'DOC':'docx','RTF':'docx','ODT':'docx','XLS':'xlsx','ODS':'xlsx','PPT':'pptx','ODP':'pptx'}[file_type]
                with tempfile.TemporaryDirectory() as tmp:
                    source=Path(tmp)/('source.'+file_type.lower());shutil.copyfile(path,source)
                    self.convert_office(source,Path(tmp),convert)
                    converted=Path(tmp)/('source.'+convert)
                    if not converted.exists():raise AppError('CONVERSION_UNAVAILABLE')
                    result=self.extract(converted,convert.upper());result['warning']='변환한 사본에서 추출했습니다. '+result['warning'];return result
            else:return {'state':'UNSUPPORTED','blocks':[],'warning':'이 형식은 원문만 보관합니다.','error_code':'UNSUPPORTED_FORMAT'}
            return {'state':'PARTIAL' if partial else 'READY' if blocks else 'PARTIAL','blocks':blocks,'warning':' '.join(dict.fromkeys(warnings)) or ('추출 상한을 넘은 범위가 있습니다.' if partial else ''),'error_code':''}
        except AppError as e:return {'state':'FAILED','blocks':blocks,'warning':'내용 추출을 완료하지 못했습니다. 원문은 보관했습니다.','error_code':e.code}
        except Exception as e:return {'state':'FAILED','blocks':blocks,'warning':'내용 추출 중 오류가 발생했습니다. 원문은 보관했습니다.','error_code':type(e).__name__[:80]}

    def _ocr(self,path):
        if not shutil.which('tesseract'):return ''
        command=['tesseract',str(path),'stdout','-l','kor+eng']
        if self._ocr_metadata()['ocr_model']!='system':command+=['--tessdata-dir',str(self.ocr_model_dir)]
        try:result=subprocess.run(command,capture_output=True,timeout=60)
        except subprocess.TimeoutExpired:return ''
        return result.stdout.decode('utf-8',errors='replace').strip() if result.returncode==0 else ''

    def _ocr_pdf(self,path,page,password):
        if not shutil.which('pdftoppm'):return ''
        with tempfile.TemporaryDirectory() as tmp:
            command=['pdftoppm','-f',str(page),'-l',str(page),'-r','130','-singlefile','-png']
            if password:
                from pypdf import PdfReader,PdfWriter
                reader=PdfReader(path);reader.decrypt(password);writer=PdfWriter();writer.add_page(reader.pages[page-1])
                decrypted=Path(tmp)/'selected-page.pdf'
                with decrypted.open('wb') as out:writer.write(out)
                decrypted.chmod(0o600);path=decrypted
                command=['pdftoppm','-f','1','-l','1','-r','130','-singlefile','-png']
            command +=[str(path),str(Path(tmp)/'page')]
            try:result=subprocess.run(command,capture_output=True,timeout=60)
            except subprocess.TimeoutExpired:return ''
            return self._ocr(Path(tmp)/'page.png') if result.returncode==0 else ''

    @staticmethod
    def convert_office(source,outdir,format='pdf'):
        if not shutil.which('libreoffice'):return False
        with tempfile.TemporaryDirectory() as profile:
            user=Path(profile)/'user';user.mkdir()
            (user/'registrymodifications.xcu').write_text('<?xml version="1.0"?><oor:items xmlns:oor="http://openoffice.org/2001/registry"><item oor:path="/org.openoffice.Office.Common/Security/Scripting"><prop oor:name="MacroSecurityLevel" oor:op="fuse"><value>3</value></prop></item></oor:items>')
            result=subprocess.run(['libreoffice','-env:UserInstallation='+Path(profile).as_uri(),'--headless','--convert-to',format,'--outdir',str(outdir),str(source)],capture_output=True,timeout=120)
            return result.returncode==0
