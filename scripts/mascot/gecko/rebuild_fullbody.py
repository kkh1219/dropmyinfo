"""Reproduce the full-body baseline failure, fix, saved-file checks and previews."""
import os,sys,subprocess
from pathlib import Path
ROOT=Path(__file__).resolve().parents[3];HERE=Path(__file__).resolve().parent
OUT=ROOT/'test-results/gecko-fullbody';OUT.mkdir(parents=True,exist_ok=True)
BLENDER=os.environ.get('BLENDER_BIN','/Applications/Blender.app/Contents/MacOS/Blender')
def run(script,args=(),expected=0,label=''):
    result=subprocess.run([BLENDER,'-b','--python-exit-code','1','--python',str(HERE/script),'--',*args],cwd=ROOT,capture_output=True,text=True)
    (OUT/(script.removesuffix('.py')+label+'.txt')).write_text(result.stdout+result.stderr)
    print(script,label,result.returncode,flush=True)
    if result.returncode!=expected:raise RuntimeError(result.stdout+result.stderr)
run('inspect_fullbody.py',label='-before')
run('validate_fullbody.py',('assets/mascot/checkpoints/gecko-19-joint-polish.blend','before'),expected=1,label='-before')
run('build_fullbody.py')
run('add_fullbody_review.py')
run('inspect_fullbody.py',('test-results/gecko-fullbody/gecko-manual-20-fullbody-review.blend','after'),label='-after')
run('validate_fullbody.py',label='-after')
if '--no-render' not in sys.argv:run('render_fullbody.py',('after',),label='-after')
if '--video' in sys.argv:run('render_fullbody.py',('after','video'),label='-video')
