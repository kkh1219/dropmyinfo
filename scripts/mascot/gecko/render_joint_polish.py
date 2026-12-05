"""Render the same neutral and bent poses before/after joint cleanup."""
import sys
from pathlib import Path
import bpy
sys.path.insert(0,str(Path(__file__).resolve().parent))
from polish_common import OUT,SOURCE,DEST,POSES,VIEWS,pose,setup_render,view
args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
which=args[0] if args else 'after'
bpy.ops.wm.open_mainfile(filepath=str(SOURCE if which=='before' else DEST))
scene,camera=setup_render()
names=args[1:] or VIEWS.keys()
for name in names:
    pose(name);view(camera,*VIEWS[name])
    scene.render.filepath=str(OUT/(which+'-'+name+'.png'))
    bpy.ops.render.render(write_still=True)
