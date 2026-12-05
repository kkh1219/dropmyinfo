"""Rebuild the mouth review from the preserved approved eye checkpoint."""
import os
from pathlib import Path
import shutil
import subprocess

here = Path(__file__).resolve().parent
blender = os.environ.get("BLENDER_BIN") or shutil.which("blender")
if not blender:
    blender = "/Applications/Blender.app/Contents/MacOS/Blender"
for script in ("inspect_mouth.py", "plan_mouth.py", "build_mouth_tongue.py", "validate_mouth_tongue.py", "render_mouth_tongue.py"):
    subprocess.run([blender, "-b", "--python-exit-code", "1", "--python", str(here / script)], check=True)
