"""Sandboxed document parsing child; secrets never enter command arguments."""
import json
import resource
import sys
from pathlib import Path
from dropmyinfo.adapters.parsers import DocumentParser

if sys.platform.startswith('linux'):
    resource.setrlimit(resource.RLIMIT_AS,(2*1024**3,2*1024**3))
    resource.setrlimit(resource.RLIMIT_CPU,(1200,1200))
    resource.setrlimit(resource.RLIMIT_FSIZE,(512*1024**2,512*1024**2))
    resource.setrlimit(resource.RLIMIT_NOFILE,(128,128))
payload=json.loads(sys.stdin.read())
result=DocumentParser().extract(Path(sys.argv[1]),sys.argv[2],payload.get('password'))
sys.stdout.write(json.dumps(result,ensure_ascii=False))
