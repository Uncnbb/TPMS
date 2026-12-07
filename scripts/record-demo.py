"""Record real browser interactions using an isolated test database."""
import os
import sys
import subprocess
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'tests'))
from support import Server
import imageio_ffmpeg

if __name__ == '__main__':
    with Server() as server:
        env = {**os.environ, 'TPMS_FFMPEG': imageio_ffmpeg.get_ffmpeg_exe(),
               'TPMS_TEST_TODAY': str(server.one("SELECT date('now','localtime')"))}
        raise SystemExit(subprocess.run(['node', str(Path(__file__).with_suffix('.cjs')), server.url], env=env).returncode)
