#!/usr/bin/env python3
"""TLS 终止代理：公网 443 -> 本地 127.0.0.1:18080。

只依赖 Python 标准库。HTTP 后端只绑 127.0.0.1，代理对外暴露 HTTPS。
"""
import ipaddress
import os
import socket
import ssl
import threading

LISTEN = ("0.0.0.0", 8443)   # 腾讯云轻量通常 443 需要备案；用 8443
BACKEND = ("127.0.0.1", 18080)
CERT = "/opt/launcher-svc/tls/cert.pem"
KEY = "/opt/launcher-svc/tls/key.pem"
ALLOWED = os.environ.get("LAUNCHER_ALLOWED_IPS", "")


def ip_ok(ip):
    if not ALLOWED:
        return False
    try:
        a = ipaddress.ip_address(ip)
        for c in ALLOWED.split(","):
            c = c.strip()
            if c and a in ipaddress.ip_network(c, strict=False):
                return True
    except ValueError:
        pass
    return False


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
    try:
        if not ip_ok(addr[0]):
            body = b'HTTP/1.0 403 Forbidden\r\nContent-Length: 14\r\nConnection: close\r\n\r\nip not allowed'
            conn.sendall(body)
            return
        be = socket.create_connection(BACKEND, timeout=10)
        # 先读取 HTTP 请求头，注入真实 IP 后再转发（后端只绑本地，信任此头）
        try:
            head = b""
            conn.settimeout(5)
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
        except (OSError, socket.timeout):
            pass
        pipe(be, conn)
    finally:
        conn.close()


def main():
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain(CERT, KEY)
    ctx.minimum_version = ssl.TLSVersion.TLSv1_2
    srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind(LISTEN)
    srv.listen(128)
    srv.settimeout(None)
    with ctx.wrap_socket(srv, server_side=True) as tls:
        while True:
            conn, addr = tls.accept()
            threading.Thread(target=handle, args=(conn, addr), daemon=True).start()


if __name__ == "__main__":
    main()
