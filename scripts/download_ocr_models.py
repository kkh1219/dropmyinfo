"""Pinned public weights, installed at build time; OCR runtime stays offline."""
import argparse
import hashlib
import json
from pathlib import Path
from urllib.request import urlopen

REVISION='e12c65a915945e4c28e237a9b52bc4a8f39a0cec'
MODELS={'kor':'f888d4038348a0c3d25151e7f452bda0d74ca275b18cab146798bcbb94084fff',
        'eng':'8280aed0782fe27257a68ea10fe7ef324ca0f8d85bd2fd145d1c2b560bcb66ba'}


def download(url):
    with urlopen(url,timeout=60) as response:return response.read(32*1024**2+1)


def install(target,fetch=download):
    target=Path(target);target.mkdir(parents=True,exist_ok=True)
    for lang,expected in MODELS.items():
        path=target/(lang+'.traineddata')
        if path.is_file() and hashlib.sha256(path.read_bytes()).hexdigest()==expected:continue
        raw=fetch(f'https://raw.githubusercontent.com/tesseract-ocr/tessdata_best/{REVISION}/{lang}.traineddata')
        if len(raw)>32*1024**2 or hashlib.sha256(raw).hexdigest()!=expected:raise ValueError('OCR model checksum mismatch: '+lang)
        temp=path.with_suffix('.tmp');temp.write_bytes(raw);temp.replace(path)
    (target/'manifest.json').write_text(json.dumps({'version':1,'repository':'tesseract-ocr/tessdata_best','revision':REVISION,'sha256':MODELS},indent=2)+'\n')


if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--target',required=True)
    install(parser.parse_args().target)
    print('Pinned Korean/English OCR models verified')
