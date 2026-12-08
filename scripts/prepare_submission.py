"""Export committed source and real Git history, excluding ignored live data.

Run after committing. Does not upload, change access, tag or rewrite history.
"""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import zipfile

ROOT=Path(__file__).resolve().parents[1]


def git(*args):
    return subprocess.check_output(['git',*args],cwd=ROOT,stderr=subprocess.PIPE)


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--out',type=Path,default=ROOT/'.runtime/submission-20261208');args=parser.parse_args()
    if git('status','--porcelain').strip():raise SystemExit('Commit current changes before preparing a submission.')
    target=args.out.resolve()
    if not target.is_relative_to(ROOT/'.runtime'):raise SystemExit('Use a private output directory under .runtime.')
    target.mkdir(parents=True,exist_ok=True);head=git('rev-parse','HEAD').decode().strip()
    source=target/'dropmyinfo-source.zip';bundle=target/'dropmyinfo-history.bundle'
    source_tmp=target/'source.tmp';bundle_tmp=target/'history.tmp'
    git('archive','--format=zip','--prefix=dropmyinfo/','--output',str(source_tmp),head)
    with zipfile.ZipFile(source_tmp) as archive:
        assert archive.testzip() is None
        for name in archive.namelist():
            relative=name.removeprefix('dropmyinfo/')
            assert not relative.startswith(('.runtime/','.git/','.venv/','node_modules/','test-results/'))
            assert relative!='.env' and not relative.endswith(('.pem','.key','.p12'))
    git('bundle','create',str(bundle_tmp),'--all')
    verified=git('bundle','verify',str(bundle_tmp)).decode()
    source_tmp.replace(source);bundle_tmp.replace(bundle)
    (target/'git-log.txt').write_bytes(git('log','--date=iso-strict','--pretty=fuller'))
    (target/'git-log-stat.txt').write_bytes(git('log','--date=iso-strict','--stat'))
    (target/'bundle-verification.txt').write_text(verified)
    files={}
    for path in [source,bundle,target/'git-log.txt',target/'git-log-stat.txt',target/'bundle-verification.txt']:
        digest=hashlib.sha256()
        with path.open('rb') as stream:
            for chunk in iter(lambda:stream.read(1024*1024),b''):digest.update(chunk)
        files[path.name]={'bytes':path.stat().st_size,'sha256':digest.hexdigest()}
    manifest={'schema_version':1,'repository':'https://github.com/kkh1219/dropmyinfo','commit':head,'commit_count':int(git('rev-list','--count','HEAD')),'first_commit':git('rev-list','--max-parents=0','HEAD').decode().strip(),'source':'committed tracked files only','git_history':'all existing refs; no fabricated dates','runtime_database_credentials_included':False,'files':files}
    (target/'manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
    print(json.dumps({'directory':str(target),'commit':head,'commit_count':manifest['commit_count'],'files':list(files)},ensure_ascii=False))


if __name__=='__main__':main()
