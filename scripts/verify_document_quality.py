"""Synthetic real API corpus; no AI, credentials or production data access."""
from pathlib import Path
import hashlib
import io
import json
import time
import zipfile
import httpx
from docx import Document
from pptx import Presentation
from pptx.util import Inches
from openpyxl import Workbook
from pypdf import PdfWriter
from pypdf.generic import DictionaryObject, NameObject, DecodedStreamObject

ORIGIN = 'http://127.0.0.1:18769'
OUT = Path('test-results/ai-quality')
OUT.mkdir(parents=True, exist_ok=True)
rows = []


def fixtures():
    files = {}
    files['無関係な題名.txt'] = '原文 UTF-8\r\n청록수달텍스트 원본 공백  보존\r\n'.encode()
    d = Document()
    for i in range(1, 61):
        d.add_paragraph(f'DOCX_PART_{i:03} 자료의 실제 본문입니다. ' + ('FINAL_DOCX_060' if i == 60 else '중간 문단'))
    b = io.BytesIO(); d.save(b); files['식단.docx'] = b.getvalue()
    deck = Presentation()
    for i in range(1, 61):
        slide = deck.slides.add_slide(deck.slide_layouts[6])
        t = slide.shapes.add_textbox(Inches(1), Inches(1), Inches(7), Inches(4))
        t.text = f'PPT_SLIDE_{i:03} 네트워크 보안 수업. ' + ('인증서와 TLS의 검증 원리를 설명한다. ' * 13)
        if i == 1: t.text += '첫 결론은 통신 암호화만으로 상대 신원을 보장할 수 없다는 것이다.'
        if i == 30: t.text += '검증용 발표 일정은 2027년 3월 12일이다.'
        if i == 60: t.text += 'FINAL_TLS_060 마지막 결론은 인증서 검증을 끄면 안 된다는 것이다.'
    b = io.BytesIO(); deck.save(b); files['요리레시피.pptx'] = b.getvalue()
    w = Workbook(); w.active.title = '측정 결과'; w.active.append(['자료', '값'])
    w.active.append(['XLSX_SAVED_VALUE', 480000]); w.active['C3'] = '=SUM(B2:B2)'
    b = io.BytesIO(); w.save(b); files['표.xlsx'] = b.getvalue()
    pdf = PdfWriter()
    font = DictionaryObject({NameObject('/Type'): NameObject('/Font'), NameObject('/Subtype'): NameObject('/Type1'), NameObject('/BaseFont'): NameObject('/Helvetica')})
    for i in range(1, 61):
        page = pdf.add_blank_page(612, 792)
        page[NameObject('/Resources')] = DictionaryObject({NameObject('/Font'): DictionaryObject({NameObject('/F1'): font})})
        stream = DecodedStreamObject(); stream.set_data(f'BT /F1 12 Tf 40 720 Td (PDF_PAGE_{i:03} '.encode()+('FINAL_PDF_060' if i == 60 else 'Network security').encode()+b') Tj ET')
        page[NameObject('/Contents')] = stream
    b = io.BytesIO(); pdf.write(b); files['페이지.pdf'] = b.getvalue()
    b = io.BytesIO()
    with zipfile.ZipFile(b, 'w') as z:
        z.writestr('Contents/section0.xml', '<root><p><t>HWPX_ORIGINAL 문단 위치와 한글 텍스트 보존</t></p></root>')
    files['한글.hwpx'] = b.getvalue()
    return files


def main():
    docs = {}
    with httpx.Client(base_url=ORIGIN, timeout=40) as client:
        r = client.post('/api/v1/owner/setup', headers={'Origin': ORIGIN}, json={'password':'isolated-flow-password','confirmation':'isolated-flow-password','bootstrap':'isolated-flow-bootstrap'})
        if r.status_code != 201:
            r = client.post('/api/v1/session/login', headers={'Origin':ORIGIN}, json={'password':'isolated-flow-password'})
        r.raise_for_status(); client.headers.update({'Origin':ORIGIN,'X-CSRF-Token':r.json()['csrf_token']})
        def api(path, method='GET', **kw):
            r = client.request(method,'/api/v1'+path,**kw); r.raise_for_status(); return r.json()
        cases = fixtures()
        for name, raw in cases.items():
            r = client.post('/api/v1/uploads', files={'file':(name,raw)}, data={'idempotency_key':'document-quality:'+hashlib.sha256(raw).hexdigest(),'ai_allowed':'false'})
            r.raise_for_status(); d = r.json()
            deadline = time.monotonic()+45
            while time.monotonic() < deadline:
                d = api('/documents/'+d['id'])
                if d['extraction_state'] not in ['PENDING','RUNNING'] and d['search_state'] not in ['PENDING','RUNNING']:break
                time.sleep(.2)
            assert d['extraction_state']=='READY',(name,d['extraction_state'],d.get('warning'))
            assert d['ai_allowed'] is False and d['summary_kind']!='chatgpt'
            received = client.get('/api/v1/documents/'+d['id']+'/original').content
            assert received==raw and hashlib.sha256(raw).hexdigest()==d['sha256']
            docs[name]=d
            rows.append({'kind':'real-upload-extract-original','file':name,'id':d['id'],'revision_id':d['revision_id'],'sha256':d['sha256'],'blocks':len(d['blocks']),'ai_allowed':False})
        for name, term, loc, position in [
            ('식단.docx','FINAL_DOCX_060','paragraph',60),('요리레시피.pptx','FINAL_TLS_060','slide',60),('페이지.pdf','FINAL_PDF_060','page',60),('표.xlsx','XLSX_SAVED_VALUE','cell_range','A2'),('한글.hwpx','HWPX_ORIGINAL',None,None),('無関係な題名.txt','청록수달텍스트',None,None)]:
            result = api('/search','POST',json={'query':term,'filters':{},'limit':40})
            item = next(x for x in result['items'] if x['id']==docs[name]['id'])
            if loc=='paragraph':assert docs[name]['blocks'][-1]['locator']['paragraph_id']=='p60'
            elif loc: assert item['locator'][loc]==position,(name,item['locator'])
            rows.append({'kind':'body-search-late-source','file':name,'term':term,'locator':item.get('locator')})
        for name, field in [('요리레시피.pptx','slide'),('페이지.pdf','page')]:
            assert {b['locator'][field] for b in docs[name]['blocks']}==set(range(1,61))
            rows.append({'kind':'all-60-source-units','file':name,'units':60})
        from dropmyinfo.application.summarization import source_parts
        packed=source_parts(docs['요리레시피.pptx'])
        assert len(packed)>1,len(packed)
        joined=''.join(b['text'] for part in packed for b in part)
        assert all(b['text'] in joined for b in docs['요리레시피.pptx']['blocks'])
        assert all(len(json.dumps(part,ensure_ascii=False))<=12000 for part in packed)
        rows.append({'kind':'summary-input-coverage-without-generation','source_units':60,'parts':len(packed),'first_middle_last_present':all(f'PPT_SLIDE_{i:03}' in joined for i in [1,30,60]),'actual_model_quality':'NOT_RUN'})
        assert any(b.get('formula')=='=SUM(B2:B2)' for b in docs['표.xlsx']['blocks'])
        rows.append({'kind':'formula-preserved-not-executed'})
        sheet=docs['표.xlsx']
        calculation=api('/calculations','POST',json={'document_id':sheet['id'],'revision_id':sheet['revision_id'],'sheet':'측정 결과','range':'B2:C3','operation':'sum'})
        assert calculation['result']=='480000' and calculation['numeric_count']==1
        rows.append({'kind':'saved-values-calculation-without-formula-execution','result':calculation['result'],'numeric_count':calculation['numeric_count']})
        note=api('/annotations','POST',json={'content':'원문과 별도로 보존할 검증 메모','idempotency_key':'quality-note'})
        assert api('/annotations/'+note['id'])['content']==note['content']
        for name,raw in cases.items():
            d=api('/documents/'+docs[name]['id'])
            assert d['revision_id']==docs[name]['revision_id']
            assert client.get('/api/v1/documents/'+d['id']+'/original').content==raw
        rows.append({'kind':'all-originals-revisions-and-note-preserved'})
        scope=api('/scope-snapshots','POST',json={'document_ids':[sheet['id']]})
        assert scope['eligible_count']==0
        denied=client.post('/api/v1/answers',json={'scope_id':scope['id'],'question':'금액은?','client_request_id':'quality-blocked-answer'})
        assert denied.status_code==409 and denied.json()['code']=='NO_EVIDENCE'
        rows.append({'kind':'ai-excluded-source-rejected-before-inference','error_code':'NO_EVIDENCE'})
        body='명시 발표 일정은 2027년 3월 12일입니다.\n회의 일정 2027년 3월 13일은 취소되었습니다.\n행사 3월 14일. 회의 2027-02-30. 작성일 2027-03-15.'
        d=api('/captures','POST',json={'kind':'text','content':body,'title':'일정 경계 검사','idempotency_key':'quality-calendar','ai_allowed':False})
        cal=api('/calendar?month=2027-03'); items=[x for x in cal['items'] if x['document_id']==d['id']]
        dates={x['date'] for x in items}
        rows.append({'kind':'calendar-positive-and-negative','dates':sorted(dates),'cancelled_date_absent':'2027-03-13' not in dates,'source_refs_valid':all(x['revision_id']==d['revision_id'] and x['block_id'] and x['quote'] for x in items)})
        report={'rows':rows,'documents':{k:{'id':v['id'],'revision_id':v['revision_id'],'title':v['title']} for k,v in docs.items()},'calendar_doc_id':d['id'],'actual_model_quality':'NOT_RUN_PROVIDER_LIMIT_UNCONFIRMED','real_ai_requests':0}
        (OUT/'corpus.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
        assert dates=={'2027-03-12'},dates
        print(f'{len(rows)} real document quality checks passed; actual AI calls 0')


if __name__=='__main__': main()
