#!/usr/bin/env python3
"""Local-only static server and fixed-destination JSON-RPC proxy."""
import json
import os
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parent / 'web'
HOST = os.environ.get('HOST', '127.0.0.1')
PORT = int(os.environ.get('PORT', '8000'))
RPC_URL = os.environ.get('RPC_URL', 'http://127.0.0.1:8545')
MAX_BODY = 128 * 1024

class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Referrer-Policy', 'no-referrer')
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def do_GET(self):
        if self.path == '/api/config':
            return self.reply(200, {'rpcProxy': '/api/rpc', 'rpcTarget': RPC_URL})
        if self.path == '/':
            self.path = '/index.html'
        return super().do_GET()

    def reply(self, status, data):
        body = json.dumps(data, ensure_ascii=False).encode('utf-8')
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        if self.path != '/api/rpc':
            return self.reply(404, {'error': 'Unknown endpoint'})
        if self.headers.get('Origin') not in (None, f'http://{HOST}:{PORT}', f'http://localhost:{PORT}'):
            return self.reply(403, {'error': 'Origin denied'})
        try:
            length = int(self.headers.get('Content-Length', '-1'))
            if length < 1 or length > MAX_BODY:
                return self.reply(413, {'error': 'Invalid body length'})
            body = self.rfile.read(length)
            req = json.loads(body)
            calls = req if isinstance(req, list) else [req]
            if not calls or len(calls) > 30 or any(not isinstance(c, dict) or c.get('jsonrpc') != '2.0' or not isinstance(c.get('method'), str) for c in calls):
                return self.reply(400, {'error': 'Invalid JSON-RPC request'})
            request = Request(RPC_URL, data=body, headers={'Content-Type': 'application/json'}, method='POST')
            try:
                with urlopen(request, timeout=25) as response:
                    output = response.read(2 * 1024 * 1024)
                    status = response.status
            except HTTPError as exc:
                output = exc.read(2 * 1024 * 1024)
                status = exc.code
            self.send_response(status)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(output)))
            self.end_headers()
            self.wfile.write(output)
        except (ValueError, json.JSONDecodeError) as exc:
            self.reply(400, {'error': str(exc)})
        except (URLError, TimeoutError, OSError) as exc:
            self.reply(502, {'error': f'RPC unavailable: {exc}'})

if __name__ == '__main__':
    parsed = urlparse(RPC_URL)
    if parsed.scheme not in ('http', 'https') or not parsed.netloc:
        raise SystemExit('RPC_URL must be an HTTP(S) URL')
    if HOST not in ('127.0.0.1', 'localhost', '::1'):
        raise SystemExit('For safety this demo must bind to localhost only.')
    print(f'Website: http://{HOST}:{PORT} | RPC backend: {RPC_URL}')
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
