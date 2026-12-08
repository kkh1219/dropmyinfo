"""Run inside the actual CPU worker image, including OCR/LibreOffice binaries."""
import shutil,subprocess,zipfile
import pytest
from pathlib import Path
from dropmyinfo.adapters.parsers import DocumentParser
pytestmark=pytest.mark.skipif(not shutil.which('libreoffice'),reason='Requires the document-processing Docker image')

def test_office_preview_and_pdf_text(tmp_path):
    from docx import Document
    from dropmyinfo.adapters.artifacts import ArtifactStore
    from uuid import uuid4
    p=tmp_path/'source.docx';d=Document();d.add_paragraph('Actual office conversion and original PDF text');d.save(p)
    store=ArtifactStore(tmp_path/'artifacts');revision=str(uuid4());store.create_preview(p,revision,'DOCX')
    pdf=store.preview(revision);assert pdf.exists()
    r=DocumentParser().extract(pdf,'PDF');assert r['state']=='READY' and any('Actual office' in b['text'] for b in r['blocks'])
    assert r['blocks'][0]['locator']['page']==1


def test_image_ocr_with_real_tesseract(tmp_path):
    from PIL import Image,ImageDraw,ImageFont
    font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',48)
    image=Image.new('RGB',(1400,220),'white');ImageDraw.Draw(image).text((30,65),'PERSONAL MEMORY SEARCH 4729',font=font,fill='black');p=tmp_path/'ocr.png';image.save(p)
    r=DocumentParser().extract(p,'PNG')
    assert any('4729' in b['text'] for b in r['blocks'])
    assert 'kor' in subprocess.check_output(['tesseract','--list-langs'],text=True)


@pytest.mark.parametrize('kind',['PNG','PDF'])
def test_mixed_language_notice_and_scanned_page_keep_facts(tmp_path,kind):
    from PIL import Image,ImageDraw,ImageFont
    import re
    font=ImageFont.truetype('/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc',24)
    image=Image.new('RGB',(1400,300),'white');draw=ImageDraw.Draw(image)
    for i,line in enumerate(['가상 시험 공지','일시: 2027년 3월 12일 09:00 - 09:50','장소: 가상 강의실 301호','SQL Server Oracle CONNECT RESOURCE','오픈북 아님']):draw.text((30,20+48*i),line,font=font,fill='#34556a')
    source=tmp_path/('notice.'+kind.lower());image.save(source,format=kind)
    before=source.read_bytes();result=DocumentParser().extract(source,kind)
    text=' '.join(b['text'] for b in result['blocks']);flat=re.sub(r'\s+','',text)
    assert all(term in flat for term in ['2027','09:00','09:50','301','SQLServer','Oracle']),result
    assert 'OCR' in result['warning'] and result['blocks'][0]['ocr_policy_version']==2
    assert source.read_bytes()==before
    if kind=='PDF':assert result['blocks'][0]['locator']=={'kind':'page','page':1}


def test_presentation_slide_locator(tmp_path):
    from pptx import Presentation
    from pptx.util import Inches
    p=tmp_path/'slides.pptx';d=Presentation();slide=d.slides.add_slide(d.slide_layouts[6]);slide.shapes.add_textbox(Inches(1),Inches(1),Inches(6),Inches(1)).text='Actual presentation content';d.save(p)
    r=DocumentParser().extract(p,'PPTX');assert r['blocks'][0]['locator']['slide']==1
    assert r['blocks'][0]['text']=='Actual presentation content'


def test_hwpx_content_is_extracted_without_running_document_code(tmp_path):
    p=tmp_path/'document.hwpx'
    with zipfile.ZipFile(p,'w') as z:z.writestr('Contents/section0.xml','<root><p><t>한글 문서의 실제 문단</t></p></root>')
    r=DocumentParser().extract(p,'HWPX');assert r['blocks'][0]['text']=='한글 문서의 실제 문단'


def test_encrypted_pdf_requires_password_and_preserves_actual_text(tmp_path):
    from docx import Document
    from dropmyinfo.adapters.artifacts import ArtifactStore
    from uuid import uuid4
    from pypdf import PdfReader,PdfWriter
    p=tmp_path/'source.docx';d=Document();d.add_paragraph('Protected actual document content');d.save(p)
    store=ArtifactStore(tmp_path/'artifacts');revision=str(uuid4());store.create_preview(p,revision,'DOCX')
    writer=PdfWriter();writer.append(PdfReader(store.preview(revision)));writer.encrypt('only-in-test-memory');pdf=tmp_path/'encrypted.pdf'
    with pdf.open('wb') as f:writer.write(f)
    assert DocumentParser().extract(pdf,'PDF')['state']=='LOCKED'
    r=DocumentParser().extract(pdf,'PDF','only-in-test-memory')
    assert r['state']=='READY' and 'Protected actual' in r['blocks'][0]['text']
