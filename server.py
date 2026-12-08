#!/usr/bin/env python3
"""Single-user CPD development workspace, using the Python standard library."""
import argparse
import base64
import errno
import fcntl
import hmac
import json
import mimetypes
import os
from pathlib import Path
import re
import secrets
import select
import shutil
import signal
import sqlite3
import ssl
import struct
import subprocess
import sys
import termios
import threading
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from socketserver import ThreadingMixIn
from urllib.parse import parse_qs, quote, unquote, urlsplit

from modelgate import ModelGateRelay
from workflow import (STAGES, WD2MD, SAFE_NAME, MAX_ZIP, IMAGE_TYPES, TEXT_TYPES, WorkflowError,
                      install_skill, skill_catalog, artifacts)
from workflow_runtime import Workflow


ROOT = Path(__file__).resolve().parent
DATA = Path(os.environ.get("CPD_DATA_DIR", str(ROOT / "data"))).resolve()
DOCS = Path(os.environ.get("CPD_DOCS_DIR", str(ROOT / "docs"))).resolve()
UPLOADED_SKILLS = DATA / "skills"
OPENCODE = ROOT / "vendor" / "opencode"
MODELS = ("GLM5.3-Flash", "deepseek", "any")
DEFAULT_URL = "http://models.sicarrier.com/v1"
LOGIN_COOKIE = "cpd_session"
MAX_DOC = 20 * 1024 * 1024
ACTIVE = None
LOCK = threading.RLock()
SESSIONS = {}
ACCESS_TOKEN = ""
TLS = False


class Server(ThreadingMixIn, HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


class RequestError(Exception):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def db():
    connection = sqlite3.connect(str(DATA / "workspace.sqlite3"), timeout=5)
    connection.row_factory = sqlite3.Row
    return connection


def config():
    with db() as connection:
        return dict(connection.execute("SELECT name, value FROM config").fetchall())


def profiles():
    with db() as connection:
        return [dict(id=row["id"], **json.loads(row["body"]))
                for row in connection.execute("SELECT id, body FROM profiles WHERE deleted=0 ORDER BY id")]


def required(body, name, limit=4096):
    value = body.get(name, "")
    if not isinstance(value, str) or not value.strip() or len(value) > limit or "\x00" in value:
        raise RequestError("请填写有效的 " + name)
    return value.strip()


def validate_host(host):
    if not isinstance(host, dict):
        raise RequestError("主机配置格式无效")
    address = required(host, "address", 253)
    username = required(host, "username", 64)
    if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9.:%_-]*|::[a-fA-F0-9:]+", address):
        raise RequestError("请输入有效的 SSH 主机名或 IP 地址")
    if not re.fullmatch(r"[a-zA-Z0-9_][a-zA-Z0-9_.-]*", username):
        raise RequestError("SSH 用户名格式无效")
    try:
        port = int(host.get("port", 22))
        if not 1 <= port <= 65535:
            raise ValueError()
    except (TypeError, ValueError):
        raise RequestError("SSH 端口须在 1–65535 之间")
    return dict(name=required(host, "name", 80), address=address, username=username, port=port)


def validate_profile(body):
    upper = body.get("upper")
    if not isinstance(upper, dict):
        raise RequestError("请配置一台上位机")
    if upper.get("local") is True:
        upper = {"local": True, "name": required(upper, "name", 80)}
    else:
        upper = dict(validate_host(upper), local=False)
    lowers = body.get("lowers")
    if not isinstance(lowers, list) or not 1 <= len(lowers) <= 10:
        raise RequestError("每套环境需要配置 1–10 台下位机")
    paths = {}
    for name in ("cpdPath", "testPath"):
        value = required(body, name)
        if not Path(value).is_absolute() or any(ord(char) < 32 for char in value):
            raise RequestError("CPD 和测试目录须为绝对路径")
        if upper["local"] and (not Path(value).is_dir() or not os.access(value, os.R_OK | os.X_OK)):
            raise RequestError("目录不存在或当前服务用户无法访问：" + value)
        paths[name] = value
    return dict(name=required(body, "name", 80), upper=upper,
                lowers=[validate_host(host) for host in lowers], **paths)


def opencode_config(settings, relay):
    model = {
        "limit": {"context": 256000, "output": 8192},
        "modalities": {"input": ["text", "image"], "output": ["text"]},
        "variants": {level: {"reasoningEffort": value} for level, value in
                     (("off", None), ("low", "low"), ("medium", "medium"), ("high", "high"))},
    }
    return {
        "$schema": "https://opencode.ai/config.json",
        "model": "starmind/" + settings["model"],
        "provider": {"starmind": {"name": "StarMind", "npm": "@ai-sdk/openai-compatible",
                                "options": {"baseURL": relay.base_url,
                                            "apiKey": "{env:CPD_MODELGATE_RELAY_TOKEN}"},
                                "models": {name: dict(model, name=name) for name in MODELS}}},
        "autoupdate": False,
        "skills": {"paths": [str(ROOT / "skills"), str(UPLOADED_SKILLS)]},
        "instructions": [str(DATA / "workspace-context.md")],
        "permission": {"bash": "ask", "edit": "ask", "external_directory": "ask",
                       "webfetch": "ask", "websearch": "ask", "skill": skill_permissions()},
    }


def disabled_skills():
    with db() as connection:
        return {row[0] for row in connection.execute("SELECT name FROM hidden_skills")}


def skill_permissions():
    return {"*": "allow", **{name: "deny" for name in disabled_skills()}}


def skill_paths():
    hidden = disabled_skills()
    return {file.parent.name: file for root in (UPLOADED_SKILLS, ROOT / "skills")
            for file in root.glob("*/SKILL.md") if file.is_file() and file.parent.name not in hidden}


def opencode_env(settings, relay, configuration):
    env = dict(os.environ, CPD_MODELGATE_RELAY_TOKEN=relay.token,
               NO_PROXY="127.0.0.1,localhost," + os.environ.get("NO_PROXY", ""),
               no_proxy="127.0.0.1,localhost," + os.environ.get("no_proxy", ""),
               OPENCODE_CONFIG_CONTENT=json.dumps(configuration),
               OPENCODE_DISABLE_AUTOUPDATE="true", OPENCODE_DISABLE_MODELS_FETCH="true",
               OPENCODE_DISABLE_DEFAULT_PLUGINS="true")
    for key in ("XDG_CONFIG_HOME", "XDG_DATA_HOME", "XDG_CACHE_HOME", "XDG_STATE_HOME"):
        env[key] = str(DATA / "opencode" / key.lower())
    return env


def workflow_agent(cwd, prompt, stage, folder, cpd, tests):
    settings = config()
    if not settings.get("key"):
        raise WorkflowError("请先配置 ModelGate API Key")
    if not OPENCODE.is_file() or not os.access(str(OPENCODE), os.X_OK):
        raise WorkflowError("缺少内置 OpenCode")
    relay = ModelGateRelay(settings)
    configuration = opencode_config(settings, relay)
    configuration.pop("instructions")
    external = {"*": "deny"}
    for path in (folder, cpd, tests, ROOT / "skills", UPLOADED_SKILLS):
        external[str(path)] = "allow"
        external[str(path / "*")] = "allow"
    configuration["permission"] = {
        "bash": "deny" if stage == "release" else "allow",
        "edit": "allow",
        "external_directory": external,
        "webfetch": "deny", "websearch": "deny", "skill": skill_permissions(),
    }
    env = opencode_env(settings, relay, configuration)
    return [str(OPENCODE), "run", "--format", "json", "--", prompt], env, relay.close


WORKFLOW = Workflow(DATA / "workflows", workflow_agent, skill_paths, LOCK)


class Terminal:
    def __init__(self, args, cwd, env, kind, label, on_exit=None):
        self.kind, self.label = kind, label
        self.on_exit = on_exit
        self.id = secrets.token_urlsafe(18)
        self.history = bytearray()
        self.offset = 0
        self.code = None
        self.cond = threading.Condition()
        master, slave = os.openpty()
        self.master = master
        try:
            fcntl.ioctl(slave, termios.TIOCSWINSZ, struct.pack("HHHH", 24, 80, 0, 0))
            self.process = subprocess.Popen(
                [sys.executable, str(ROOT / "server.py"), "--pty-child"] + args,
                cwd=str(cwd), env=env, stdin=slave, stdout=slave, stderr=slave,
                start_new_session=True)
        except Exception:
            os.close(master)
            raise
        finally:
            os.close(slave)
        threading.Thread(target=self.read, daemon=True).start()

    def read(self):
        try:
            while True:
                ready, _, _ = select.select([self.master], [], [], 1)
                if not ready:
                    if self.process.poll() is not None:
                        break
                    continue
                chunk = os.read(self.master, 16384)
                if not chunk:
                    break
                with self.cond:
                    self.history.extend(chunk)
                    excess = len(self.history) - 1024 * 1024
                    if excess > 0:
                        del self.history[:excess]
                        self.offset += excess
                    self.cond.notify_all()
        except OSError as error:
            if error.errno != errno.EIO:
                print("PTY read:", error, file=sys.stderr)
        finally:
            code = self.process.wait()
            with self.cond:
                self.code = code
                os.close(self.master)
                self.cond.notify_all()

            if self.on_exit:
                self.on_exit()

    def poll(self, offset):
        with self.cond:
            if self.code is None and offset >= self.offset + len(self.history):
                self.cond.wait(timeout=1)
            start = min(max(offset - self.offset, 0), len(self.history))
            data = base64.b64encode(self.history[start:]).decode("ascii")
            return dict(data=data, offset=self.offset + len(self.history), code=self.code)

    def send(self, data):
        with self.cond:
            if self.code is not None or self.process.poll() is not None:
                raise RequestError("会话已结束", 409)
            descriptor = os.dup(self.master)
        try:
            remaining = memoryview(data)
            while remaining:
                remaining = remaining[os.write(descriptor, remaining):]
        except OSError:
            raise RequestError("会话已结束", 409)
        finally:
            os.close(descriptor)

    def resize(self, rows, cols):
        with self.cond:
            if self.code is None:
                fcntl.ioctl(self.master, termios.TIOCSWINSZ,
                            struct.pack("HHHH", rows, cols, 0, 0))

    def stop(self):
        if self.process.poll() is None:
            try:
                os.killpg(self.process.pid, signal.SIGHUP)
                self.process.wait(timeout=2)
            except subprocess.TimeoutExpired:
                os.killpg(self.process.pid, signal.SIGKILL)
                self.process.wait(timeout=2)
            except ProcessLookupError:
                pass


def start_terminal(body):
    global ACTIVE
    profile = next((item for item in profiles() if item["id"] == body.get("profile")), None)
    if profile is None:
        raise RequestError("请先保存并选择一套环境")
    if WORKFLOW.worker:
        raise RequestError("请等待工作流完成后再启动交互式终端", 409)
    if ACTIVE and ACTIVE.process.poll() is None:
        raise RequestError("已有一个运行中的终端，请先结束当前会话", 409)
    settings = config()
    if not settings.get("key"):
        raise RequestError("请先在模型设置中保存 API Key")
    kind = body.get("kind")
    env = dict(os.environ, TERM="xterm-256color", COLORTERM="truecolor")
    cwd = DATA
    relay = None
    if kind == "agent":
        if not OPENCODE.is_file() or not os.access(str(OPENCODE), os.X_OK):
            raise RequestError("缺少内置 OpenCode，需使用完整离线包")
        if not profile["upper"]["local"]:
            raise RequestError("OpenCode 需要部署机可访问的本地项目。远端上位机可通过 SSH 手动操作。")
        cwd = Path(profile["cpdPath"])
        if not cwd.is_dir():
            raise RequestError("CPD 项目目录已不可用")
        stage = body.get("stage")
        workflow_session = None
        workflow_note = ""
        if stage in STAGES:
            _, folder, state = WORKFLOW.location(profile)
            if folder:
                workflow_session = state["stages"][stage].get("session")
                workflow_note = "\n当前工作流节点目录：{}\n".format(folder / stage)
                if stage == "word" and (folder / stage).is_dir():
                    cwd = folder / stage
        (DATA / "workspace-context.md").write_text(
            "# CPD 工作区\n\nCPD 项目目录：{}\n\n测试项目目录：{}\n\n用户文档目录：{}\n"
            "\n请先阅读与任务相关的 skill，由用户确认业务命令和目标。\n".format(
                profile["cpdPath"], profile["testPath"], DOCS) + workflow_note, encoding="utf-8")
        relay = ModelGateRelay(settings)
        env.update(opencode_env(settings, relay, opencode_config(settings, relay)))
        args, label = [str(OPENCODE)], "OpenCode TUI"
        if workflow_session:
            args.extend(["--session", workflow_session])
    elif kind == "ssh":
        try:
            node = int(body.get("node"))
            if node < -1:
                raise ValueError()
            host = profile["upper"] if node == -1 else profile["lowers"][node]
        except (ValueError, TypeError, IndexError):
            raise RequestError("无效的目标主机")
        if host.get("local"):
            raise RequestError("此上位机为本机")
        ssh = shutil.which("ssh")
        if not ssh:
            raise RequestError("部署机缺少 OpenSSH 客户端")
        args = [ssh, "-o", "ForwardAgent=no", "-o", "ClearAllForwardings=yes",
                "-o", "StrictHostKeyChecking=yes", "-o", "ConnectTimeout=10",
                "-p", str(host["port"]), "-l", host["username"], "--", host["address"]]
        label = host["name"]
    else:
        raise RequestError("无效的会话类型")
    try:
        ACTIVE = Terminal(args, cwd, env, kind, label, relay.close if relay else None)
    except Exception:
        if relay:
            relay.close()
        raise
    return terminal_info()


def terminal_info():
    if ACTIVE is None:
        return None
    return {"id": ACTIVE.id, "kind": ACTIVE.kind, "label": ACTIVE.label,
            "running": ACTIVE.process.poll() is None}


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_request(self, code="-", size="-"):
        if code != 200 or not any(part in self.path for part in ("/output?", "/activity/")):
            super().log_request(code, size)

    def reply(self, status, payload, media="application/json", headers=None):
        if media == "application/json":
            payload = json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", media)
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        for name, value in (headers or {}).items():
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(payload)

    def read_body(self, limit):
        try:
            size = int(self.headers.get("Content-Length", 0))
        except ValueError:
            raise RequestError("请求长度无效")
        if not 0 <= size <= limit:
            self.close_connection = True
            raise RequestError("请求体过大", 413)
        return self.rfile.read(size)

    def json_body(self):
        try:
            body = json.loads(self.read_body(65536))
        except (ValueError, UnicodeError):
            raise RequestError("请求内容无效")
        if not isinstance(body, dict):
            raise RequestError("请求内容无效")
        return body

    def authenticated(self):
        cookie = self.headers.get("Cookie", "")
        cookies = dict(part.strip().split("=", 1) for part in cookie.split(";") if "=" in part)
        with LOCK:
            return SESSIONS.get(cookies.get(LOGIN_COOKIE), 0) > time.time()

    def workflow_request(self, path, method, parsed):
        parts = path.split("/")[3:]
        if not parts or not parts[0].isdigit():
            raise RequestError("环境不存在", 404)
        profile = next((item for item in profiles() if item["id"] == int(parts[0])), None)
        if profile is None:
            raise RequestError("环境不存在", 404)
        route = parts[1:]
        with LOCK:
            if not route and method == "GET":
                return self.reply(200, WORKFLOW.view(profile))
            if route == ["source"] and method == "PUT":
                WORKFLOW.upload(profile, self.read_body(MAX_DOC))
                return self.reply(200, WORKFLOW.view(profile))
            if route == ["word", "pdf"] and method == "PUT":
                WORKFLOW.upload_pdf(profile, self.read_body(MAX_ZIP))
                return self.reply(200, WORKFLOW.view(profile))
            if route == ["word", "review"] and method == "POST":
                WORKFLOW.review(profile, self.json_body().get("notes", ""))
                return self.reply(200, WORKFLOW.view(profile))
            if route == ["word", "clear-intermediate"] and method == "POST":
                self.read_body(65536)
                if ACTIVE and ACTIVE.process.poll() is None:
                    raise RequestError("请先结束交互式终端", 409)
                WORKFLOW.clear_intermediate(profile)
                return self.reply(200, WORKFLOW.view(profile))
            if route == ["reset"] and method == "POST":
                self.read_body(65536)
                WORKFLOW.restart(profile)
                return self.reply(200, WORKFLOW.view(profile))
            if route == ["stop"] and method == "POST":
                self.read_body(65536)
                WORKFLOW.stop()
                return self.reply(200, WORKFLOW.view(profile))
            if route == ["push"] and method == "POST":
                return self.reply(200, WORKFLOW.push(profile, self.json_body()))
            if len(route) == 2 and route[0] in STAGES and method == "POST":
                stage, action = route
                body = self.json_body()
                if action == "settings":
                    WORKFLOW.update(profile, stage, body)
                    return self.reply(200, WORKFLOW.view(profile))
                if action == "run":
                    if ACTIVE and ACTIVE.process.poll() is None:
                        raise RequestError("请先结束当前交互式终端", 409)
                    WORKFLOW.start(profile, stage, automatic=body.get("automatic") is True,
                                   responses=body.get("responses"))
                    return self.reply(202, WORKFLOW.view(profile))
            if len(route) == 2 and route[0] == "activity" and route[1] in STAGES and method == "GET":
                _, folder, _ = WORKFLOW.location(profile)
                logs = {}
                if folder:
                    for name in ("agent.log", "pipeline.log"):
                        file = folder / route[1] / name
                        if file.is_file() and not file.is_symlink():
                            with file.open("rb") as stream:
                                stream.seek(0, os.SEEK_END)
                                stream.seek(max(0, stream.tell() - 64 * 1024))
                                logs[name] = stream.read(64 * 1024).decode("utf-8", "replace")
                return self.reply(200, logs)
            if len(route) == 3 and route[0] == "files" and method == "GET":
                _, folder, _ = WORKFLOW.location(profile)
                stage, name = route[1:]
                if folder and stage in STAGES + ("input",) and name in artifacts(folder / stage):
                    file = folder / stage / name
                    if file.stat().st_size > MAX_ZIP:
                        raise RequestError("产物超过下载大小限制", 413)
                    preview = parse_qs(parsed.query).get("preview") == ["1"]
                    suffix = file.suffix.lower()
                    if preview and suffix in IMAGE_TYPES:
                        return self.reply(200, file.read_bytes(), IMAGE_TYPES[suffix])
                    if preview and stage == "input" and name == "source.pdf":
                        return self.reply(200, file.read_bytes(), "application/pdf")
                    if preview and suffix in TEXT_TYPES:
                        payload = file.read_bytes()[-2 * 1024 * 1024:].decode("utf-8", "replace")
                        return self.reply(200, {"text": payload})
                    return self.reply(200, file.read_bytes(), "application/octet-stream",
                                      {"Content-Disposition": "attachment; filename*=UTF-8''" + quote(name)})
        raise RequestError("工作流接口或产物不存在", 404)

    def dispatch(self):
        parsed = urlsplit(self.path)
        path = unquote(parsed.path)
        method = self.command
        if not path.startswith("/api/") and method == "GET":
            base = ROOT / "dist"
            file = (base / (path.lstrip("/") or "index.html")).resolve()
            if base not in file.parents or not file.is_file():
                raise RequestError("页面不存在", 404)
            media = "text/javascript" if file.suffix in (".js", ".mjs") else mimetypes.guess_type(str(file))[0]
            return self.reply(200, file.read_bytes(), media or "application/octet-stream")
        if method != "GET":
            origin = self.headers.get("Origin")
            if origin and urlsplit(origin).netloc != self.headers.get("Host"):
                raise RequestError("请求来源无效", 403)
        if path == "/api/session" and method == "GET":
            return self.reply(200, {"authenticated": self.authenticated()})
        if path == "/api/login" and method == "POST":
            password = self.json_body().get("token")
            if not isinstance(password, str) or not hmac.compare_digest(password.encode(), ACCESS_TOKEN.encode()):
                time.sleep(0.4)
                raise RequestError("访问口令不正确", 401)
            session = secrets.token_urlsafe(32)
            with LOCK:
                for key in [key for key, expiry in SESSIONS.items() if expiry <= time.time()]:
                    del SESSIONS[key]
                SESSIONS[session] = time.time() + 43200
            cookie = "{}={}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200".format(LOGIN_COOKIE, session)
            return self.reply(200, {}, headers={"Set-Cookie": cookie + ("; Secure" if TLS else "")})
        if not self.authenticated():
            raise RequestError("请先登录", 401)
        if path.startswith("/api/workflow/"):
            return self.workflow_request(path, method, parsed)
        if path == "/api/skills" and method == "GET":
            hidden = disabled_skills()
            return self.reply(200, [item for item in skill_catalog(ROOT / "skills", UPLOADED_SKILLS)
                                    if item["name"] not in hidden])
        if path == "/api/skills" and method == "PUT":
            with LOCK:
                WORKFLOW.idle()
                name = install_skill(self.read_body(MAX_DOC), UPLOADED_SKILLS)
            return self.reply(201, {"name": name})
        if path.startswith("/api/skills/") and method == "DELETE":
            name = path.rsplit("/", 1)[-1]
            if not SAFE_NAME.fullmatch(name) or path != "/api/skills/" + name:
                raise RequestError("无效的技能名称")
            if name == WD2MD:
                raise RequestError("WD2MD 为受保护技能，不能删除", 409)
            with LOCK:
                WORKFLOW.idle()
                if ACTIVE and ACTIVE.process.poll() is None:
                    raise RequestError("请先结束交互式终端", 409)
                target = skill_paths().get(name)
                if not target:
                    raise RequestError("技能不存在", 404)
                if target.parent.parent == UPLOADED_SKILLS:
                    shutil.rmtree(str(target.parent))
                else:
                    with db() as connection:
                        connection.execute("INSERT INTO hidden_skills (name) VALUES (?)", (name,))
            return self.reply(200, {})
        if path == "/api/state" and method == "GET":
            settings = config()
            return self.reply(200, dict(profiles=profiles(), terminal=terminal_info(),
                                       model=settings.get("model", MODELS[0]),
                                       baseURL=settings.get("baseURL", DEFAULT_URL),
                                       hasKey=bool(settings.get("key")), engineReady=OPENCODE.is_file()))
        if path == "/api/model" and method == "POST":
            body = self.json_body()
            base_url = required(body, "baseURL", 512)
            url = urlsplit(base_url)
            if url.scheme not in ("http", "https") or not url.hostname or url.username or url.query or url.fragment:
                raise RequestError("请输入有效的 HTTP(S) API 地址")
            model = body.get("model")
            if model not in MODELS:
                raise RequestError("模型不在可选列表中")
            settings = {"baseURL": base_url, "model": model}
            if body.get("key"):
                settings["key"] = required(body, "key")
            elif not config().get("key"):
                raise RequestError("首次配置需要 API Key")
            with db() as connection:
                connection.executemany("INSERT OR REPLACE INTO config VALUES (?, ?)", settings.items())
            return self.reply(200, {})
        if path == "/api/profiles" and method == "POST":
            body = self.json_body()
            encoded = json.dumps(validate_profile(body), ensure_ascii=False)
            identifier = body.get("id")
            with db() as connection:
                if identifier is None:
                    identifier = connection.execute("INSERT INTO profiles (body) VALUES (?)", (encoded,)).lastrowid
                elif connection.execute("UPDATE profiles SET body=? WHERE id=? AND deleted=0", (encoded, identifier)).rowcount != 1:
                    raise RequestError("环境不存在", 404)
            return self.reply(200, {"id": identifier})
        if path.startswith("/api/profiles/") and method == "DELETE":
            identifier = path[len("/api/profiles/"):]
            if not re.fullmatch(r"[0-9]{1,18}", identifier):
                raise RequestError("无效的环境配置")
            with LOCK:
                WORKFLOW.idle()
                if ACTIVE and ACTIVE.process.poll() is None:
                    raise RequestError("请先结束交互式终端", 409)
                with db() as connection:
                    if connection.execute("UPDATE profiles SET deleted=1 WHERE id=? AND deleted=0",
                                          (int(identifier),)).rowcount != 1:
                        raise RequestError("环境不存在", 404)
            return self.reply(200, {})
        if path == "/api/terminal" and method == "POST":
            body = self.json_body()
            with LOCK:
                info = start_terminal(body)
            return self.reply(200, info)
        if path.startswith("/api/terminal/"):
            parts = path.split("/")
            terminal = ACTIVE
            if len(parts) != 5 or not terminal or parts[3] != terminal.id:
                raise RequestError("会话不存在", 404)
            action = parts[4]
            if action == "output" and method == "GET":
                offset = int(parse_qs(parsed.query).get("offset", ["0"])[0])
                return self.reply(200, terminal.poll(offset))
            if action == "input" and method == "POST":
                terminal.send(self.read_body(65536))
                return self.reply(200, {})
            if action == "size" and method == "POST":
                body = self.json_body()
                terminal.resize(max(2, min(500, int(body["rows"]))), max(2, min(500, int(body["cols"]))))
                return self.reply(200, {})
            if action == "stop" and method == "POST":
                self.read_body(65536)
                terminal.stop()
                return self.reply(200, {})
        if path == "/api/docs" and method == "GET":
            items = [dict(name=file.name, size=file.stat().st_size) for file in sorted(DOCS.iterdir())
                     if file.is_file() and not file.is_symlink() and not file.name.startswith(".")]
            return self.reply(200, items)
        if path.startswith("/api/docs/"):
            name = path[len("/api/docs/"):]
            if not name or name.startswith(".") or "/" in name or "\\" in name or any(ord(c) < 32 for c in name):
                raise RequestError("文件名无效")
            destination = DOCS / name
            if method == "DELETE":
                with LOCK:
                    WORKFLOW.idle()
                    if ACTIVE and ACTIVE.process.poll() is None:
                        raise RequestError("请先结束交互式终端", 409)
                    if not destination.is_file() or destination.is_symlink():
                        raise RequestError("文档不存在", 404)
                    destination.unlink()
                return self.reply(200, {})
            if method == "PUT":
                data = self.read_body(MAX_DOC)
                try:
                    with destination.open("xb") as file:
                        file.write(data)
                except FileExistsError:
                    raise RequestError("同名文件已存在", 409)
                return self.reply(201, {})
            if method == "GET" and destination.is_file() and not destination.is_symlink():
                from urllib.parse import quote
                return self.reply(200, destination.read_bytes(), "application/octet-stream",
                                  {"Content-Disposition": "attachment; filename*=UTF-8''" + quote(name)})
        raise RequestError("接口不存在", 404)

    def handle_request(self):
        try:
            self.dispatch()
        except RequestError as error:
            self.close_connection = True
            self.reply(error.status, {"error": str(error)})
        except WorkflowError as error:
            self.close_connection = True
            self.reply(400, {"error": str(error)})
        except subprocess.CalledProcessError as error:
            self.close_connection = True
            message = (error.output or b"").decode("utf-8", "replace").strip()
            self.reply(400, {"error": message[-1600:] or "Git 命令执行失败"})
        except subprocess.TimeoutExpired:
            self.close_connection = True
            self.reply(408, {"error": "命令执行超时，请检查连接"})
        except (ValueError, TypeError, KeyError, sqlite3.InterfaceError):
            self.close_connection = True
            self.reply(400, {"error": "请求参数无效"})
        except (BrokenPipeError, ConnectionResetError):
            pass
        except OSError as error:
            self.close_connection = True
            print(error, file=sys.stderr)
            self.reply(500, {"error": "操作失败，请检查服务日志及目录权限"})

    do_GET = do_POST = do_PUT = do_DELETE = handle_request


def main():
    global ACCESS_TOKEN, TLS
    if sys.argv[1:2] == ["--pty-child"]:
        fcntl.ioctl(0, termios.TIOCSCTTY, 0)
        os.execvpe(sys.argv[2], sys.argv[2:], os.environ)
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=3000)
    parser.add_argument("--cert")
    parser.add_argument("--tls-key")
    args = parser.parse_args()
    if bool(args.cert) != bool(args.tls_key):
        parser.error("--cert and --tls-key must be supplied together")
    os.umask(0o077)
    DATA.mkdir(mode=0o700, parents=True, exist_ok=True)
    DOCS.mkdir(mode=0o700, parents=True, exist_ok=True)
    with db() as connection:
        connection.execute("CREATE TABLE IF NOT EXISTS config (name TEXT PRIMARY KEY, value TEXT NOT NULL)")
        connection.execute("CREATE TABLE IF NOT EXISTS profiles (id INTEGER PRIMARY KEY, body TEXT NOT NULL, deleted INTEGER NOT NULL DEFAULT 0)")
        if "deleted" not in {column[1] for column in connection.execute("PRAGMA table_info(profiles)")}:
            connection.execute("ALTER TABLE profiles ADD COLUMN deleted INTEGER NOT NULL DEFAULT 0")
        connection.execute("CREATE TABLE IF NOT EXISTS hidden_skills (name TEXT PRIMARY KEY)")
    token_file = DATA / "access-token"
    if not token_file.exists():
        token_file.write_text(secrets.token_urlsafe(24) + "\n", encoding="utf-8")
    ACCESS_TOKEN = token_file.read_text(encoding="utf-8").strip()
    if not ACCESS_TOKEN:
        parser.error("access-token is empty")
    server = Server((args.host, args.port), Handler)
    if args.cert:
        context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        context.load_cert_chain(args.cert, args.tls_key)
        server.socket = context.wrap_socket(server.socket, server_side=True)
        TLS = True
    print("CPD workspace listening on {}:{}; access token file: {}".format(
        args.host, args.port, token_file), flush=True)
    def terminate(signum, frame):
        raise SystemExit(0)

    signal.signal(signal.SIGTERM, terminate)
    try:
        server.serve_forever()
    finally:
        WORKFLOW.stop()
        if ACTIVE:
            ACTIVE.stop()
        server.server_close()


if __name__ == "__main__":
    main()
