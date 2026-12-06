"""Reproduce the rejected motion test, connected-tail fix, and saved-file checks."""
import os,sys,subprocess
from pathlib import Path
ROOT=Path(__file__).resolve().parents[3];HERE=Path(__file__).resolve().parent
OUT=ROOT/'test-results/gecko-tail-orbit';OUT.mkdir(parents=True,exist_ok=True)
BLENDER=os.environ.get('BLENDER_BIN','/Applications/Blender.app/Contents/MacOS/Blender')
def run(script,args=(),expected=0,label=''):
    result=subprocess.run([BLENDER,'-b','--python-exit-code','1','--python',str(HERE/script),'--',*args],cwd=ROOT,capture_output=True,text=True)
    (OUT/(script.removesuffix('.py')+label+'.txt')).write_text(result.stdout+result.stderr)
    print(script,label,result.returncode,flush=True)
    if result.returncode!=expected:raise RuntimeError(result.stdout+result.stderr)
run('validate_tail_orbit.py',('assets/mascot/checkpoints/gecko-20-fullbody.blend','before'),expected=1,label='-before')
run('build_tail_orbit.py')
run('validate_tail_orbit.py',label='-after')
if '--no-render' not in sys.argv:run('render_tail_orbit.py')
if '--video' in sys.argv:run('render_tail_orbit.py',('video',),label='-video')
