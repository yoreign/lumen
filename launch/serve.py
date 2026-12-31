"""Local-only fallback for the compiled edition. Run with python3 -IS."""
import sys

if sys.version_info < (3, 8):
    sys.exit("Lumen needs Python 3.8+ or Node.js 22.18+.")

import errno
import importlib.util
import json
import re
import os
import socket
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from socketserver import TCPServer
from urllib.parse import unquote

# Load exactly the bundled module. Keep -I isolation and do not add the
# working directory or the extracted app folder to Python's search path.
spec = importlib.util.spec_from_file_location("lumen_updates", Path(__file__).with_name("updates.py"))
updates = importlib.util.module_from_spec(spec)
spec.loader.exec_module(updates)

HOST = "127.0.0.1"
PORT = 4173
ROOT = Path(__file__).resolve().parents[1] / "dist"
# Explicit MIME types keep module workers and WebAssembly independent of
# platform-specific file associations, especially on Windows.
TYPES = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json",
    ".webmanifest": "application/manifest+json",
    ".wasm": "application/wasm",
    ".pdf": "application/pdf",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".ttf": "font/ttf",
    ".svg": "image/svg+xml",
    ".webp": "image/webp",
    ".png": "image/png",
    ".txt": "text/plain; charset=utf-8",
}
POLICY = (
    "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; "
    "script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; "
    "img-src 'self' blob: data:; font-src 'self' blob: data:; "
    "worker-src 'self' blob:; connect-src 'self' blob:"
)


class LocalServer(ThreadingHTTPServer):
    request_queue_size = 32
    allow_reuse_address = sys.platform != "win32"

    def server_bind(self):
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        # HTTPServer normally looks up this machine's hostname on the network.
        TCPServer.server_bind(self)
        self.server_name, self.server_port = self.server_address

    def prepare(self, files):
        current, _ = self.snapshots
        next_files = {
            name: (TYPES.get(Path(name).suffix, "application/octet-stream"), data)
            for name, data in files.items()
        }

        def activate():
            self.snapshots = next_files, current

        return activate

    def load(self, root):
        worker = root / "sw.js"
        script = worker.read_bytes() if worker.is_file() and not worker.is_symlink() else b""
        manifest = re.search(rb"^const expected = (\{.*\})$", script, re.MULTILINE)
        allowed = (set(json.loads(manifest[1])) | {"/sw.js"}) if manifest else None
        assets = {}
        for folder, _, names in os.walk(root):
            for name in names:
                file = Path(folder) / name
                path = "/" + file.relative_to(root).as_posix()
                if (allowed is not None and path not in allowed) or file.is_symlink() or not file.is_file():
                    continue
                mime = TYPES.get(file.suffix, "application/octet-stream")
                assets[path] = mime, file.read_bytes()
        self.snapshots = assets, {}
        base = updates.build_info(assets["/index.html"][1], script)
        self.updater = updates.Updater(root.parent, base, self.prepare) if base else None


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_POST(self):
        if self.server.updater and self.path.startswith("/api/updates"):
            self.server.updater.handle(self)
            return
        if (self.command == "GET" and self.path == "/api/updates"
                and self.headers.get_all("X-Lumen-Update") == ["1"]):
            self.send_response(204)
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            return
        self.send_error(404)

    def do_HEAD(self):
        if self.path.startswith("/api/updates"):
            self.do_POST()
            return
        path = unquote(self.path.split("?", 1)[0])
        current, previous = self.server.snapshots
        asset = current.get("/index.html" if path == "/" else path)
        if asset is None and path.startswith("/assets/"):
            asset = previous.get(path)
        if asset is None:
            self.send_error(404)
            return
        mime, data = asset
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Security-Policy", POLICY)
        self.send_header("X-Frame-Options", "DENY")
        self.end_headers()
        if self.command == "GET":
            self.wfile.write(data)

    do_GET = do_HEAD


def main():
    if not (ROOT / "index.html").is_file():
        sys.exit("Extract all of Lumen-local.zip. In source, run npm run build first.")
    try:
        with LocalServer((HOST, PORT), Handler) as server:
            # Snapshot regular files exactly once. Requests never map directly
            # to a filesystem path and cannot list folders or access user files.
            server.load(ROOT)
            url = f"http://{HOST}:{PORT}/"
            print(f"Lumen is ready at {url}")
            print(f"Try Moonlight at {url}?theme=moonlight")
            print(f"Open the study guide at {url}#tour")
            print("Keep this window open. Press Ctrl+C to stop.")
            print("Use the same address and browser profile each time.", flush=True)
            server.serve_forever()
    except KeyboardInterrupt:
        pass
    except OSError as error:
        if error.errno in (errno.EADDRINUSE, errno.EACCES):
            sys.exit(f"Port {PORT} is unavailable. Check which app is running. Leave unfamiliar processes alone.")
        sys.exit(str(error))


if __name__ == "__main__":
    main()
