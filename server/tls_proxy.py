#!/usr/bin/env python3
"""TLS 终止代理：公网 8443 -> 本地 127.0.0.1:18080。

只依赖 Python 标准库。HTTP 后端只绑 127.0.0.1，代理对外暴露 HTTPS。

2026-12-23 修复：
  - 以前是 ctx.wrap_socket(srv, server_side=True) 后 tls.accept()，
    任何一次握手失败（客户端断开、明文 HTTP、爬虫乱 TLS）都会抛异常把
    主进程打死，systemd 每 2 秒重启一次，进入重启风暴，服务实质不可用。
    现在改为 accept() 拿裸 socket，握手放进每个连接自己的线程并包 try/except。
  - 去掉了按来源 IP 的白名单：用户设备走运营商 NAT，出口 IP 会变
    （21 日 113.132.23.75 → 23 日 117.36.0.160），白名单一换就把正常
    用户拦在门外。真正的鉴权是后端 X-Launcher-Token（+ 后端只监听
    127.0.0.1），这里只做连接数/超时保护。
"""
import os
import socket
import ssl
import threading
import time

LISTEN = ("0.0.0.0", 8443)   # 腾讯云轻量通常 443 需要备案；用 8443
BACKEND = ("127.0.0.1", 18080)
CERT = "/opt/launcher-svc/tls/cert.pem"
KEY = "/opt/launcher-svc/tls/key.pem"

HANDSHAKE_TIMEOUT = 10
HEADER_TIMEOUT = 10
MAX_CONNECTIONS = 256

_active = 0
_lock = threading.Lock()


def log(msg):
    try:
        print(time.strftime("%Y-%m-%d %H:%M:%S"), msg, flush=True)
    except Exception:
        pass


def pipe(a, b):
    try:
        while True:
            d = a.recv(65536)
            if not d:
                break
            b.sendall(d)
    except (OSError, ConnectionError):
        pass
    finally:
        try: a.shutdown(socket.SHUT_RDWR)
        except OSError: pass
        try: b.shutdown(socket.SHUT_RDWR)
        except OSError: pass


def handle(conn, addr):
    be = None
    try:
        try:
            conn.settimeout(HANDSHAKE_TIMEOUT)
            conn = ctx.wrap_socket(conn, server_side=True)
        except (ssl.SSLError, OSError) as e:
            # 握手失败只是这一个连接的事，绝不上升成进程级异常
            log(f"handshake failed from {addr[0]}: {type(e).__name__}: {e}")
            return

        try:
            conn.settimeout(HEADER_TIMEOUT)
            be = socket.create_connection(BACKEND, timeout=10)
            head = b""
            while b"\r\n\r\n" not in head and len(head) < 65536:
                d = conn.recv(4096)
                if not d:
                    break
                head += d
            marker = b"\r\n\r\n"
            mi = head.find(marker)
            if mi >= 0:
                hpart = head[:mi]
                rest = head[mi + len(marker):]
                be.sendall(hpart + f"\r\nX-Real-IP: {addr[0]}\r\n\r\n".encode() + rest)
            else:
                be.sendall(head)
            conn.settimeout(None)
            threading.Thread(target=pipe, args=(conn, be), daemon=True).start()
        except (OSError, socket.timeout) as e:
            log(f"proxy failed from {addr[0]}: {type(e).__name__}: {e}")
            return
        pipe(be, conn)
    except Exception as e:                       # 兜底：任何单连接异常都不许杀掉 accept 循环
        log(f"handle crashed from {addr[0]}: {type(e).__name__}: {e}")
    finally:
        try: conn.close()
        except Exception: pass
        if be is not None:
            try: be.close()
            except Exception: pass
        global _active
        with _lock:
            _active = max(0, _active - 1)


ctx = None


def main():
    global ctx
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(CERT, KEY)
    ctx.minimum_version = ssl.TLSVersion.TLSv1_2

    srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind(LISTEN)
    srv.listen(128)
    log(f"listening on {LISTEN[0]}:{LISTEN[1]} -> {BACKEND[0]}:{BACKEND[1]}")

    while True:
        try:
            conn, addr = srv.accept()
        except OSError as e:
            log(f"accept error: {e}")
            time.sleep(0.2)
            continue
        global _active
        with _lock:
            if _active >= MAX_CONNECTIONS:
                log(f"too many connections, dropping {addr[0]}")
                try: conn.close()
                except Exception: pass
                continue
            _active += 1
        try:
            t = threading.Thread(target=handle, args=(conn, addr), daemon=True)
            t.start()
        except Exception as e:
            log(f"spawn failed: {e}")
            with _lock:
                _active = max(0, _active - 1)
            try: conn.close()
            except Exception: pass


if __name__ == "__main__":
    main()
