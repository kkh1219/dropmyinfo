"""Reproduce the failing baseline, local cleanup, saved-file tests and renders."""
import os,subprocess,sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[3]
HERE=Path(__file__).resolve().parent
OUT=ROOT/'test-results/gecko-polish';OUT.mkdir(parents=True,exist_ok=True)
BLENDER=os.environ.get('BLENDER_BIN','/Applications/Blender.app/Contents/MacOS/Blender')
def run(script,args=(),expected=0):
    result=subprocess.run([BLENDER,'-b','--python-exit-code','1','--python',str(HERE/script),'--',*args],cwd=ROOT,capture_output=True,text=True)
    tag=('-'+args[0]) if script.startswith('render_') else ('-baseline' if expected else '')
    (OUT/(script.removesuffix('.py')+tag+'.txt')).write_text(result.stdout+result.stderr)
    print(script,result.returncode,flush=True)
    if result.returncode!=expected:raise RuntimeError(result.stdout+result.stderr)
run('measure_joint_polish.py')
run('validate_joint_polish.py',('assets/mascot/checkpoints/gecko-18-smooth-tongue.blend','before'),expected=1)
run('build_joint_polish.py')
run('add_polish_review.py')
run('measure_joint_polish.py',('test-results/gecko-polish/gecko-manual-19-joint-polish-review.blend','after'))
run('validate_joint_polish.py')
if '--no-render' not in sys.argv:
    run('render_joint_polish.py',('before','right-knee','eyes-side','eyes-up'))
    run('render_joint_polish.py',('after',))
