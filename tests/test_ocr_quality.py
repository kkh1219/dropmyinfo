"""Synthetic OCR failures and source preservation; no external AI requests."""
import hashlib
import subprocess
from types import SimpleNamespace
from PIL import Image
from dropmyinfo.adapters.parsers import DocumentParser


def test_ocr_timeout_preserves_original_and_reports_partial(tmp_path,monkeypatch):
    source=tmp_path/'notice.png';Image.new('RGB',(100,80),'white').save(source)
    before=source.read_bytes()
    monkeypatch.setattr('shutil.which',lambda _: '/usr/bin/tesseract')
    def timeout(*a,**kw):raise subprocess.TimeoutExpired('tesseract',60)
    monkeypatch.setattr('subprocess.run',timeout)
    result=DocumentParser().extract(source,'PNG')
    assert result['state']=='PARTIAL' and result['blocks']==[] and 'OCR' in result['warning']
    assert source.read_bytes()==before


def test_image_ocr_warns_and_keeps_locator_and_verbatim_text(tmp_path,monkeypatch):
    source=tmp_path/'notice.png';Image.new('RGB',(120,90),'white').save(source)
    monkeypatch.setattr(DocumentParser,'_ocr',lambda *a:'SQL Server 2027년 3월 12일 09:00 오픈북 아님')
    result=DocumentParser().extract(source,'PNG')
    assert result['state']=='READY' and '원본' in result['warning'] and 'OCR' in result['warning']
    assert result['blocks'][0]['text']=='SQL Server 2027년 3월 12일 09:00 오픈북 아님'
    assert result['blocks'][0]['locator']=={'kind':'image','bbox':[0,0,120,90]}
    assert result['blocks'][0]['ocr_policy_version']==2


def test_available_pinned_models_are_used_without_a_network_call(tmp_path,monkeypatch):
    for lang in ['kor','eng']:(tmp_path/(lang+'.traineddata')).write_bytes(b'test-model')
    seen=[]
    monkeypatch.setattr('shutil.which',lambda _: '/usr/bin/tesseract')
    def run(command,**kwargs):
        seen.append(command);assert kwargs['timeout']==60
        return SimpleNamespace(returncode=0,stdout='원문 SQL Server'.encode())
    monkeypatch.setattr('subprocess.run',run)
    assert DocumentParser(ocr_model_dir=tmp_path)._ocr(tmp_path/'input.png')=='원문 SQL Server'
    assert '--tessdata-dir' in seen[0] and str(tmp_path) in seen[0]


def test_ocr_model_download_rejects_wrong_hash_and_keeps_previous_file(tmp_path,monkeypatch):
    import importlib.util
    from pathlib import Path
    spec=importlib.util.spec_from_file_location('download_ocr_models',Path(__file__).resolve().parents[1]/'scripts/download_ocr_models.py')
    models=importlib.util.module_from_spec(spec);spec.loader.exec_module(models)
    target=tmp_path/'kor.traineddata';target.write_bytes(b'previous')
    monkeypatch.setattr(models,'MODELS',{'kor':hashlib.sha256(b'correct').hexdigest()})
    try:models.install(tmp_path,fetch=lambda url:b'corrupt')
    except ValueError:pass
    else:raise AssertionError('Corrupt model was accepted')
    assert target.read_bytes()==b'previous'


def test_scanned_page_timeout_keeps_other_pdf_pages(tmp_path,monkeypatch):
    import pypdf
    monkeypatch.setattr(pypdf,'PdfReader',lambda _:SimpleNamespace(is_encrypted=False,pages=[SimpleNamespace(extract_text=lambda:'Original PDF text stays searchable.'),SimpleNamespace(extract_text=lambda:'')]))
    monkeypatch.setattr('shutil.which',lambda _: '/usr/bin/pdftoppm')
    def timeout(*a,**kw):raise subprocess.TimeoutExpired('pdftoppm',60)
    monkeypatch.setattr('subprocess.run',timeout)
    result=DocumentParser().extract(tmp_path/'scan.pdf','PDF')
    assert result['state']=='PARTIAL' and len(result['blocks'])==1
    assert result['blocks'][0]['text']=='Original PDF text stays searchable.'
    assert result['blocks'][0]['locator']=={'kind':'page','page':1}
    assert '2쪽 OCR 미완료' in result['warning']


def test_reviewed_ocr_refresh_archives_old_text_and_never_calls_ai(owner):
    from io import BytesIO
    from dropmyinfo.domain.rules import AppError
    c=owner.app_container
    image=BytesIO();Image.new('RGB',(120,90),'white').save(image,format='PNG');raw=image.getvalue()
    d=c.library.ingest(BytesIO(raw),'가상 공지.png','image/png','ocr-review',ai_allowed=True)
    # Finish extraction/index without enabling an external provider.
    for _ in range(12):
        if not c.worker.run_once():break
    d=c.repo.get('documents',d['id'])
    c.repo.update('documents',d['id'],{'search_text':'50ㄴServer 안내','blocks':[{'id':'b1','text':'50ㄴServer 안내','kind':'ocr','locator':{'kind':'image','bbox':[0,0,120,90]}}],'summary':'이전 요약','summary_kind':'chatgpt'})
    d=c.repo.get('documents',d['id'])
    # A pending old analysis must not race a reviewed replacement.
    for job in c.repo.list('jobs',document_id=d['id']):
        if job['stage']=='SUMMARY':c.repo.update('jobs',job['id'],{'state':'CANCELLED'})
    result={'state':'READY','blocks':[{'id':'b1','text':'SQL Server 안내','kind':'ocr','locator':{'kind':'image','bbox':[0,0,120,90]},'ocr_policy_version':2}],'warning':'OCR 원본 대조'}
    updated=c.library.refresh_ocr_extraction(d['id'],result,d['version'])
    assert updated['revision_id']!=d['revision_id'] and updated['sha256']==d['sha256']
    assert updated['summary']==d['summary'] and updated['topic_ids']==d['topic_ids']
    assert c.library.blobs.path(d['sha256']).read_bytes()==raw
    archive=c.repo.kv_get('summary-report:v1:'+d['id']+':review:ocr:'+d['revision_id'])
    assert archive['blocks']==d['blocks'] and archive['summary']==d['summary']
    for _ in range(12):
        if not c.worker.run_once():break
    assert not any(j['stage']=='SUMMARY' and j['revision_id']==updated['revision_id'] for j in c.repo.list('jobs',document_id=d['id']))
    assert c.library.search('SQL Server')['items'][0]['id']==d['id'] and c.ai.request_count==0
    with __import__('pytest').raises(AppError):c.library.refresh_ocr_extraction(d['id'],result,d['version'])
