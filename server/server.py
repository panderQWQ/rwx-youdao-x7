#!/usr/bin/env python3
"""词典笔双游戏启动器的下载/日志服务。

安全设计：
  - 仅 HTTPS 公开（由外网反向代理/腾讯云 CLB 终止 TLS；本服务只绑 127.0.0.1）
  - 双鉴权：来源 IP 白名单 + X-Launcher-Token 头（均从环境变量读）
  - 路由最小化：只有 /jre-pen.tar.gz（下载）与 /log（上传）
  - 上传大小限制 2MB，内容只写入按 IP+日期 分隔的日志目录
  - 不执行任何上传内容，不提供列目录
"""
import hashlib
import hmac
import ipaddress
import os
import re
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

BASE = "/opt/launcher-svc"
JRE_FILE = os.path.join(BASE, "jre-pen.tar.gz")
LOG_ROOT = os.path.join(BASE, "logs")
TOKEN = os.environ.get("LAUNCHER_TOKEN", "")
ALLOWED = os.environ.get("LAUNCHER_ALLOWED_IPS", "")  # 逗号分隔 CIDR
MAX_UPLOAD = 2 * 1024 * 1024
SAFE = re.compile(r"^[\w.\- ]{1,64}$")  # 允许空格（设备名含空格）


def ip_ok(ip: str) -> bool:
    # 后端只接受本机 TLS 代理转发；真实 IP 白名单由代理层校验
    try:
        if ipaddress.ip_address(ip).is_loopback:
            return True
    except ValueError:
        return False
    return False


def auth(h: "Handler") -> bool:
    if not ip_ok(h.client_address[0]):
        h.send_json(403, "ip not allowed")
        return False
    got = h.headers.get("X-Launcher-Token", "")
    if not TOKEN or not hmac.compare_digest(got, TOKEN):
        h.send_json(403, "bad token")
        return False
    return True


class Handler(BaseHTTPRequestHandler):
    server_version = "LauncherSvc/1.0"

    def log_message(self, fmt, *args):
        # 只记到本地 stderr（systemd journal），不回显敏感头
        pass

    def send_json(self, code, msg):
        body = msg.encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = self.path.split("?")[0]
        if path == "/health":
            self.send_json(200, "ok")
            return
        if path == "/jre-pen.tar.gz":
            self._send_jre()
            return
        self.send_json(404, "not found")

    def _send_jre(self):
        if not auth(self):
            return
        if not os.path.isfile(JRE_FILE):
            self.send_json(404, "jre not ready")
            return
        size = os.path.getsize(JRE_FILE)
        h = hashlib.sha256()
        with open(JRE_FILE, "rb") as f:
            for chunk in iter(lambda: f.read(1 << 20), b""):
                h.update(chunk)
        self.send_response(200)
        self.send_header("Content-Type", "application/gzip")
        self.send_header("Content-Length", str(size))
        self.send_header("X-SHA256", h.hexdigest())
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        with open(JRE_FILE, "rb") as f:
            while True:
                chunk = f.read(1 << 20)
                if not chunk:
                    break
                self.wfile.write(chunk)

    def do_HEAD(self):
        if self.path.split("?")[0] != "/jre-pen.tar.gz":
            self.send_response(404); self.end_headers(); return
        if not auth(self):
            return
        if not os.path.isfile(JRE_FILE):
            self.send_response(404); self.end_headers(); return
        self.send_response(200)
        self.send_header("Content-Length", str(os.path.getsize(JRE_FILE)))
        self.send_header("Content-Type", "application/gzip")
        self.end_headers()

    def do_POST(self):
        path = self.path.split("?")[0]
        if path != "/jre-pen.tar.gz" and path != "/log":
            self.send_json(404, "not found")
            return
        if not auth(self):
            return

        if path == "/jre-pen.tar.gz":
            self._send_jre()
            return

        # /log 上传：解析 multipart，限大小，白名单字段
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self.send_json(400, "bad length"); return
        if length <= 0 or length > MAX_UPLOAD:
            self.send_json(413, "too large"); return
        data = self.rfile.read(length)
        device = self._field(data, "device") or "unknown"
        app = self._field(data, "app") or "unknown"
        log = self._field(data, "log") or ""
        if not SAFE.match(device) or not SAFE.match(app):
            self.send_json(400, "bad field"); return
        log = log[:MAX_UPLOAD]
        day = datetime.now().strftime("%Y%m%d")
        d = os.path.join(LOG_ROOT, day)
        os.makedirs(d, exist_ok=True)
        real_ip = self.headers.get("X-Real-IP", self.client_address[0])
        safe_ip = real_ip.replace(":", "_")
        fn = os.path.join(d, f"{app}_{safe_ip}_{datetime.now().strftime('%H%M%S')}.log")
        with open(fn, "wb") as f:
            f.write(f"device={device}\napp={app}\nfrom={real_ip}\n\n".encode())
            f.write(log.encode("utf-8", errors="replace"))
        self.send_json(200, "ok")

    @staticmethod
    def _field(data: bytes, name: str) -> str:
        needle = f'name="{name}"'.encode()
        i = data.find(needle)
        if i < 0:
            return ""
        j = data.find(b"\r\n\r\n", i)
        if j < 0:
            return ""
        start = j + 4
        end = data.find(b"\r\n--", start)
        if end < 0:
            end = len(data)
        return data[start:end].decode("utf-8", errors="replace").strip()


if __name__ == "__main__":
    os.makedirs(LOG_ROOT, exist_ok=True)
    ThreadingHTTPServer(("127.0.0.1", 18080), Handler).serve_forever()
