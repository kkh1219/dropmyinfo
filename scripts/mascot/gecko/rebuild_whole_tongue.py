"""Rebuild the 17th review from the preserved 16th source checkpoint."""
import os
from pathlib import Path
import shutil
import subprocess

here = Path(__file__).resolve().parent
blender = os.environ.get("BLENDER_BIN") or shutil.which("blender") or "/Applications/Blender.app/Contents/MacOS/Blender"
for script in ("build_whole_tongue.py", "validate_whole_tongue.py", "render_whole_tongue.py"):
    subprocess.run([blender, "-b", "--python-exit-code", "1", "--python", str(here / script)], check=True)
