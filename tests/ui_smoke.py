"""Run the real browser suite against a private, disposable instance."""
import os
import subprocess
from support import ROOT, Server

if __name__ == "__main__":
    with Server() as server:
        raise SystemExit(subprocess.run(
            [os.getenv("TPMS_NODE","node"),str(ROOT/"tests"/"ui_smoke.cjs"),server.url],
            env={**os.environ,"TPMS_TEST_TODAY":str(server.one("SELECT date('now','localtime')"))}).returncode)

