"""Loopback-only Chat Completions relay with bounded pre-stream retries."""
import hmac
import json
from http.server import BaseHTTPRequestHandler, HTTPServer
import random
import secrets
from socketserver import ThreadingMixIn
import threading
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, Request, build_opener


RETRY_POLICY = {
    "mode": "normal",
    "maxRetries": 100,
    "backoff": {"initialDelayMs": 1000, "maxDelayMs": 30000, "jitterRatio": 0.2},
}
RETRYABLE_STATUS = {408, 429, 500, 502, 503, 504}


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class RelayServer(ThreadingMixIn, HTTPServer):
    daemon_threads = True


class ModelGateRelay:
    def __init__(self, settings):
        self.stop_event = threading.Event()
        self.token = secrets.token_urlsafe(32)
        auth = ("Bearer " + self.token).encode()
        endpoint = settings["baseURL"].rstrip("/") + "/chat/completions"
        opener = build_opener(NoRedirect())
        stop = self.stop_event

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_POST(self):
                try:
                    self.relay()
                except (BrokenPipeError, ConnectionResetError):
                    pass

            def relay(self):
                if self.path != "/chat/completions":
                    self.send_error(404)
                    return
                if not hmac.compare_digest(self.headers.get("Authorization", "").encode(), auth):
                    self.send_error(401)
                    return
                try:
                    size = int(self.headers.get("Content-Length", "0"))
                    if not 0 < size <= 64 * 1024 * 1024:
                        raise ValueError()
                except ValueError:
                    self.send_error(413)
                    return
                try:
                    body = json.loads(self.rfile.read(size))
                    if not isinstance(body, dict):
                        raise ValueError()
                except (ValueError, UnicodeError):
                    self.send_error(400, "Invalid chat completion request")
                    return
                body.pop("max_tokens", None)
                body.pop("max_completion_tokens", None)
                headers = {
                    "Content-Type": "application/json",
                    "Accept": "text/event-stream, application/json",
                }
                if settings.get("authMode") != "none":
                    headers["Authorization"] = "Bearer " + settings["key"]
                request = Request(endpoint, data=json.dumps(body, ensure_ascii=False).encode("utf-8"), headers=headers)
                for attempt in range(RETRY_POLICY["maxRetries"] + 1):
                    if stop.is_set():
                        return
                    try:
                        result = opener.open(request, timeout=120)
                    except HTTPError as error:
                        if error.code not in RETRYABLE_STATUS or attempt == RETRY_POLICY["maxRetries"]:
                            result = error
                        else:
                            error.close()
                            result = None
                    except (URLError, TimeoutError):
                        # The upstream may have accepted the POST before disconnecting.
                        self.send_error(502, "ModelGate connection failed")
                        return
                    if result is not None:
                        with result:
                            self.send_response(result.getcode())
                            self.send_header("Content-Type", result.headers.get("Content-Type", "application/json"))
                            self.end_headers()
                            while not stop.is_set():
                                chunk = result.read1(8192)
                                if not chunk:
                                    break
                                self.wfile.write(chunk)
                        return
                    backoff = RETRY_POLICY["backoff"]
                    delay = min(backoff["maxDelayMs"], backoff["initialDelayMs"] * 2 ** attempt)
                    ratio = backoff["jitterRatio"]
                    if stop.wait(min(backoff["maxDelayMs"], delay * random.uniform(1 - ratio, 1 + ratio)) / 1000):
                        return

        self.server = RelayServer(("127.0.0.1", 0), Handler)
        self.base_url = "http://127.0.0.1:{}".format(self.server.server_port)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def close(self):
        self.stop_event.set()
        self.server.shutdown()
        self.server.server_close()
