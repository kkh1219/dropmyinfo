import hashlib
import pytest

pytestmark=pytest.mark.integration


def upload(owner, raw, name='note.txt'):
    r=owner.post('/api/v1/uploads',files={'file':(name,raw,'application/octet-stream')},data={'idempotency_key':name,'ai_allowed':'false'})
    assert r.status_code==201,r.text
    return r.json()


@pytest.mark.parametrize('encoding',['utf-8','cp949','utf-16'])
def test_text_preview_reads_original_without_ai_or_pdf(owner,encoding):
    text='김치찌개 레시피\r\n\r\n  김치와 두부\t넣기\n<script>alert(1)</script>'
    raw=text.encode(encoding);d=upload(owner,raw)
    ai=owner.app_container.ai
    ai.generate=lambda *a,**kw:pytest.fail('Preview must not call AI')
    r=owner.get(f"/api/v1/documents/{d['id']}/preview-info")
    assert r.status_code==200,r.text
    assert r.json()=={'kind':'text','text':text,'truncated':False}
    original=owner.get(f"/api/v1/documents/{d['id']}/original")
    assert original.content==raw
    assert hashlib.sha256(original.content).hexdigest()==d['sha256']


def test_empty_text_preview_and_bounded_large_text(owner):
    d=upload(owner,b'','empty.txt')
    assert owner.get(f"/api/v1/documents/{d['id']}/preview-info").json()=={'kind':'text','text':'','truncated':False}
    raw=('한글'*(1024*1024)).encode()
    d=upload(owner,raw,'large.txt')
    r=owner.get(f"/api/v1/documents/{d['id']}/preview-info")
    assert r.status_code==200
    data=r.json()
    assert data['kind']=='text' and data['truncated'] is True
    assert 0<len(data['text'].encode())<=1024*1024 and '\ufffd' not in data['text']


def test_unavailable_preview_returns_guidance_instead_of_raw_404(owner):
    d=upload(owner,b'unsupported','unknown.bin')
    r=owner.get(f"/api/v1/documents/{d['id']}/preview-info")
    assert r.status_code==200 and r.json()['kind']=='unavailable'
    d=upload(owner,b'invalid-office','office.docx')
    r=owner.get(f"/api/v1/documents/{d['id']}/preview-info")
    assert r.status_code==200 and r.json()['kind']=='unavailable'
    p=owner.app_container.artifacts.preview(d['revision_id'])
    p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(b'%PDF-1.4')
    assert owner.get(f"/api/v1/documents/{d['id']}/preview-info").json()['kind']=='pdf'


@pytest.mark.parametrize('name,raw,kind',[('file.pdf',b'%PDF-1.4','pdf'),('file.png',b'png','image'),('file.md',b'# heading\n','text'),('file.csv',b'a,b\n1,2','text')])
def test_preview_kind_matches_source_type(owner,name,raw,kind):
    d=upload(owner,raw,name)
    assert owner.get(f"/api/v1/documents/{d['id']}/preview-info").json()['kind']==kind


def test_preview_uses_selected_revision_and_rejects_foreign_revision(owner):
    d=upload(owner,b'original','first.txt');other=upload(owner,b'other','other.txt')
    r=owner.post(f"/api/v1/documents/{d['id']}/revisions",files={'file':('new.txt',b'new','text/plain')},data={'expected_version':d['version'],'idempotency_key':'revision'})
    assert r.status_code==201,r.text
    assert owner.get(f"/api/v1/documents/{d['id']}/preview-info").json()['text']=='new'
    assert owner.get(f"/api/v1/documents/{d['id']}/preview-info?revision_id={d['revision_id']}").json()['text']=='original'
    assert owner.get(f"/api/v1/documents/{d['id']}/preview-info?revision_id={other['revision_id']}").status_code==404


def test_missing_original_reports_error_without_writing(owner):
    d=upload(owner,b'text');owner.app_container.library.blobs.path(d['sha256']).unlink()
    r=owner.get(f"/api/v1/documents/{d['id']}/preview-info")
    assert r.status_code==503 and r.json()['code']=='MISSING_ORIGINAL'


def test_preview_requires_authentication(client):
    assert client.get('/api/v1/documents/private/preview-info').status_code==401
