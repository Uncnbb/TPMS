"""Test-only server with an isolated SQLite directory. Uses the Python standard library."""
from contextlib import closing
from datetime import date, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.error import HTTPError
from urllib.request import Request, build_opener, ProxyHandler
import json
import os
import socket
import sqlite3
import subprocess
import time

ROOT = Path(__file__).resolve().parents[1]
STUDENT, TEACHER, ADMIN = "2023080909001", "T2018007", "A2012003"
INITIAL, CHANGED = "123456", "Lab-Study-2026"
LOCAL = build_opener(ProxyHandler({}))

def future(days=2):
    return (date.today() + timedelta(days=days)).isoformat()

def next_day(weekday):
    return future((weekday - date.today().isoweekday()) % 7 + 7)

class Server:
    def __init__(self):
        self.temp = TemporaryDirectory(prefix="tpms-test-")
        self.data = Path(self.temp.name)
        self.db = self.data / "tpms.db"
        with closing(socket.socket()) as sock:
            sock.bind(("127.0.0.1", 0))
            self.port = sock.getsockname()[1]
        self.url = "http://127.0.0.1:" + str(self.port)
        self.proc = None

    def start(self):
        binary = Path(os.environ.get("TPMS_TEST_EXE", ROOT / "bin" / ("pms_server.exe" if os.name == "nt" else "pms_server")))
        self.proc = subprocess.Popen([str(binary), "--root", str(ROOT), "--port", str(self.port), "--data-dir", str(self.data)],
            stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        for _ in range(120):
            if self.proc.poll() is not None:
                raise RuntimeError(self.proc.stderr.read().decode("utf-8", "replace"))
            try:
                if self.call("GET", "health")[0] == 200:
                    return self
            except OSError:
                pass
            time.sleep(.025)
        raise RuntimeError("Test server did not start")

    def stop(self):
        if self.proc:
            self.proc.terminate()
            self.proc.wait(timeout=8)
            self.proc.stderr.close()
            self.proc = None

    def __enter__(self):
        try:
            return self.start()
        except Exception:
            self.__exit__(None, None, None)
            raise

    def __exit__(self, *args):
        self.stop()
        self.temp.cleanup()

    def call(self, method, path, body=None, token=None):
        headers = {"Content-Type": "application/json"}
        if token:
            headers["Authorization"] = "Bearer " + token
        req = Request(self.url + "/api/v1/" + path,
            data=None if body is None else json.dumps(body).encode(), headers=headers, method=method)
        try:
            result = LOCAL.open(req, timeout=8)
        except HTTPError as error:
            result = error
        with result:
            return result.status, json.load(result)

    def expect(self, method, path, body=None, token=None, status=200, code=None):
        actual, reply = self.call(method, path, body, token)
        expected_code = (0 if status == 200 else code)
        assert actual == status and (expected_code is None or reply["code"] == expected_code), (method,path,actual,reply)
        return reply["data"] if actual == 200 else reply

    def login(self, account, password=INITIAL, change=True):
        data = self.expect("POST", "auth/login", {"account":account, "password":password})
        if change and data["user"]["mustChangePassword"]:
            self.expect("PUT", "users/me/password", {"oldPassword":password,"newPassword":CHANGED}, data["token"])
        return data["token"]

    def sql(self, sql, params=()):
        with closing(sqlite3.connect(self.db, timeout=8)) as db:
            rows = db.execute(sql, params).fetchall()
            db.commit()
            return rows

    def one(self, sql, params=()):
        return self.sql(sql, params)[0][0]

