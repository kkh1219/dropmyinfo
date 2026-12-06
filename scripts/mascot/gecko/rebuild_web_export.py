"""Run the approved-21 => web-22 asset pipeline without enabling a website UI."""
import os,sys,subprocess
from pathlib import Path

ROOT=Path(__file__).resolve().parents[3]
OUT=ROOT/'test-results/gecko-web-export';OUT.mkdir(parents=True,exist_ok=True)
HERE=Path(__file__).resolve().parent
BLENDER=os.environ.get('BLENDER_BIN','/Applications/Blender.app/Contents/MacOS/Blender')
PYTHON=os.environ.get('WEB_VALIDATION_PYTHON',str(ROOT/'.venv/bin/python'))

def run(label,command):
    print(label,flush=True)
    with (OUT/(label+'.log')).open('w') as log:
        subprocess.run(command,cwd=ROOT,stdout=log,stderr=subprocess.STDOUT,check=True)

def blender(label,script,*args):
    run(label,[BLENDER,'-b','--python-exit-code','1','--python',str(HERE/script),'--',*args])

blender('prepare','prepare_web_export.py')
blender('surface','validate_web_surface.py')
blender('export','export_web_glb.py')
run('three',['node',str(HERE/'sample_web_three.mjs')])
run('runtime',[PYTHON,str(HERE/'validate_web_runtime.py')])
if '--no-render' not in sys.argv:
    blender('renders','render_web_export.py',*(['--video'] if '--video' in sys.argv else []))
print('Saved web asset and validation evidence. Website integration remains a separate stage.')
