"""Rebuild the continuous mouth/tongue review and its true-speed preview."""
import os
from pathlib import Path
import shutil
import subprocess

here = Path(__file__).resolve().parent
blender = os.environ.get("BLENDER_BIN") or shutil.which("blender") or "/Applications/Blender.app/Contents/MacOS/Blender"
for script in ("build_smooth_tongue.py", "validate_smooth_tongue.py", "render_smooth_tongue.py"):
    subprocess.run([blender, "-b", "--python-exit-code", "1", "--python", str(here / script)], check=True)
