from io import BytesIO
from pathlib import Path
import zipfile
import pytest
from dropmyinfo.adapters.parsers import DocumentParser,public_address


def test_csv_preserves_sheet_cell_locations(tmp_path):
    p=tmp_path/'매출.csv';p.write_text('제품,매출\nA,120\nB,250',encoding='utf-8')
    r=DocumentParser().extract(p,'CSV')
    assert r['state']=='READY'
    assert any(b['locator'].get('cell_range')=='B3' and b['text']=='250' for b in r['blocks'])


def test_unknown_format_never_claims_text_extraction(tmp_path):
    p=tmp_path/'unknown.bin';p.write_bytes(b'\x00\xff\x81')
    assert DocumentParser().extract(p,'BIN')['state']=='UNSUPPORTED'


def test_encoding_failure_is_not_empty_success(tmp_path):
    p=tmp_path/'bad.txt';p.write_bytes(b'\x81\x00\xff')
    assert DocumentParser().extract(p,'TXT')['state']!='READY'


def test_docx_paragraph_locator_is_not_a_fake_page(tmp_path):
    from docx import Document
    d=Document();d.add_paragraph('한국어 회의 결정 사항');p=tmp_path/'회의.docx';d.save(p)
    r=DocumentParser().extract(p,'DOCX')
    assert '회의 결정' in r['blocks'][0]['text']
    assert r['blocks'][0]['locator']['kind']=='paragraph'
    assert 'page' not in r['blocks'][0]['locator']


def test_xlsx_preserves_formula_without_executing_it(tmp_path):
    import openpyxl
    w=openpyxl.Workbook();w.active['A1']='=HYPERLINK("https://evil.invalid")';p=tmp_path/'계산.xlsx';w.save(p)
    r=DocumentParser().extract(p,'XLSX')
    assert r['blocks'][0]['formula'].startswith('=HYPERLINK')
    assert r['blocks'][0]['locator']['cell_range']=='A1'


def test_zip_expansion_limit_rejects_compression_bomb(tmp_path):
    p=tmp_path/'bad.docx'
    with zipfile.ZipFile(p,'w',zipfile.ZIP_DEFLATED) as z:z.writestr('word/document.xml','x'*2000000)
    r=DocumentParser(max_unpacked=1000).extract(p,'DOCX')
    assert r['state']=='FAILED' and r['error_code']=='ARCHIVE_LIMIT'


@pytest.mark.parametrize('ip',['127.0.0.1','::1','10.1.1.1','169.254.169.254','192.168.0.1','::ffff:127.0.0.1','0.0.0.0'])
def test_ssrf_rejects_non_public_resolved_addresses(ip):
    assert not public_address(ip)


@pytest.mark.parametrize('isolated',[False,True])
def test_xlsx_reads_extensionless_original_blob_and_retains_cell_values(tmp_path,isolated):
    import openpyxl
    from dropmyinfo.adapters.artifacts import IsolatedParser
    w=openpyxl.Workbook();w.active['A1']='원문 값';w.active['B2']=480000;w.active['C3']='=SUM(B2:B2)'
    source=tmp_path/'source.xlsx';w.save(source)
    blob=tmp_path/('a'*64);blob.write_bytes(source.read_bytes())
    parser=IsolatedParser() if isolated else DocumentParser()
    result=parser.extract(blob,'XLSX')
    assert result['state']=='READY',result
    cells={b['locator']['cell_range']:b for b in result['blocks']}
    assert cells['A1']['text']=='원문 값'
    assert cells['B2']['value']=='480000'
    assert cells['C3']['formula']=='=SUM(B2:B2)' and cells['C3']['value'] is None
    assert blob.read_bytes()==source.read_bytes()
