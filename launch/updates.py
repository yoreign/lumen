"""Verified static updates for the isolated Python launcher (same format as Node)."""

import base64
import gzip
import hashlib
import io
import json
import os
import re
import stat
import tempfile
import threading
import time
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

ASSET = "Lumen-update-v1.gz"
LATEST = "https://api.github.com/repos/yoreign/lumen/releases/latest"
DOWNLOAD = "https://github.com/yoreign/lumen/releases/download/"
HOSTS = {"release-assets.githubusercontent.com", "objects.githubusercontent.com"}
MAX_DOWNLOAD = 32 * 1024 * 1024
MAX_EXPANDED = 64 * 1024 * 1024
SLOTS = (".lumen-update-v1-a", ".lumen-update-v1-b")
PREFIX = b"LUMEN-CACHE-1 "
REQUIRED = {
    "/index.html", "/appearance.js", "/pdfjs/cmaps/78-EUC-H.bcmap",
    "/pdfjs/iccs/CGATS001Compat-v2-micro.icc",
    "/pdfjs/standard_fonts/LiberationSans-Regular.ttf", "/pdfjs/wasm/openjpeg.wasm",
    "/ocr/tesseract-core-lstm.js", "/ocr/tesseract-core-lstm.wasm", "/ocr/eng.bin",
    "/potion-en-v1.bin", "/moonlight.webp", "/moonlight.svg",
}


class Failure(Exception):
    """Expose only known states to the app. Never send paths or diagnostics."""


def verify(condition):
    if not condition:
        raise Failure("unverified")


def version(value):
    if isinstance(value, str) and re.fullmatch(r"(?:0|[1-9]\d{0,7})(?:\.(?:0|[1-9]\d{0,7})){2}", value, re.ASCII):
        return tuple(map(int, value.split(".")))
    return ()


def build_info(index, worker):
    release = re.search(rb'<meta name="lumen-version" content="([^"]+)"', index)
    cache = re.search(rb"""^const cacheName = 'lumen-static-' \+ "([a-f0-9]{18})"$""", worker, re.MULTILINE)
    if release and cache:
        name = release[1].decode("utf-8", "replace")
        if version(name):
            return {"version": name, "build": cache[1].decode()}


def unpack(data):
    verify(0 < len(data) <= MAX_DOWNLOAD)
    with gzip.GzipFile(fileobj=io.BytesIO(data)) as stream:
        raw = stream.read(MAX_EXPANDED + 1)
    verify(len(raw) <= MAX_EXPANDED)
    end = raw.find(b"\n\n")
    verify(0 < end <= 512 * 1024)
    header = raw[:end].split(b"\n")
    verify(header[0] == b"LUMEN-STATIC-1" and len(header) <= 4097)
    offset = end + 2
    files = {}
    for row in header[1:]:
        verify(len(row) <= 270)
        match = re.fullmatch(rb"((?:/[\w-][\w.-]*)+) ([1-9]\d{0,7})", row)
        verify(match)
        path = match[1].decode()
        stop = offset + int(match[2])
        verify(stop <= len(raw) and not path.startswith("/api/") and path not in files)
        files[path] = raw[offset:stop]
        offset = stop
    verify(offset == len(raw) and REQUIRED.issubset(files))
    index, worker = files["/index.html"], files["/sw.js"]
    info = build_info(index, worker)
    verify(info and re.search(rb'<script [^>]*src="/assets/[^"]+\.js"', index))
    for url in re.findall(rb'(?:src|href)="(/[^"]*)"', index):
        verify(url.decode() in files)
    paths = json.loads(re.search(rb"^const assets = (\[.*\])$", worker, re.MULTILINE)[1])
    hashes = json.loads(re.search(rb"^const expected = (\{.*\})$", worker, re.MULTILINE)[1])
    verify(isinstance(paths, list) and isinstance(hashes, dict))
    verify(len(paths) == len(files) - 1 == len(hashes) == len(set(paths)))
    for path in paths:
        verify(path != "/sw.js" and path in files)
        verify(base64.b64encode(hashlib.sha256(files[path]).digest()).decode() == hashes[path])
    return info, files


def digest(data):
    return hashlib.sha256(data).hexdigest()


def read_package(path):
    info = path.lstat()
    verify(stat.S_ISREG(info.st_mode) and info.st_size <= MAX_DOWNLOAD + len(PREFIX) + 65)
    with path.open("rb") as source:
        header = source.read(len(PREFIX) + 65)
        data = source.read(MAX_DOWNLOAD + 1)
    verify(header == PREFIX + digest(data).encode() + b"\n" and len(data) <= MAX_DOWNLOAD)
    return data


def installed(root, base):
    current, selected, active, recovered = base, None, None, False
    for name in SLOTS:
        try:
            info, files = unpack(read_package(root / name))
            if version(info["version"]) > version(current["version"]):
                current, selected, active = info, files, name
        except FileNotFoundError:
            continue
        except Exception:
            recovered = True
    return dict(current, recovered=recovered), selected, active


def persist(root, active, data, checksum):
    slot = SLOTS[1] if active == SLOTS[0] else SLOTS[0]
    target = root / slot
    if target.is_symlink() or (target.exists() and not target.is_file()):
        raise Failure("storage")
    temp = None
    try:
        with tempfile.NamedTemporaryFile(dir=root, prefix=slot + ".", suffix=".tmp", delete=False) as out:
            temp = root / out.name
            out.write(PREFIX + checksum.encode() + b"\n")
            out.write(data)
            out.flush()
            os.fsync(out.fileno())
        verify(read_package(temp) == data)
        os.replace(temp, target)
        temp = None
        return slot
    finally:
        if temp is not None:
            try:
                temp.unlink()
            except OSError:
                pass


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def read(url, limit, metadata=False):
    # Never follow a redirect from the API. On a download, allow just one
    # HTTPS hop from the exact release URL to GitHub's asset storage.
    # Require certificate and hostname checks independently of system
    # overrides of Python's default HTTPS handler. Local study still works
    # on Python installations without TLS support.
    from ssl import create_default_context
    from urllib.request import HTTPSHandler
    opener = build_opener(NoRedirect, HTTPSHandler(context=create_default_context()))
    deadline = time.monotonic() + (15 if metadata else 120)
    headers = {
        "User-Agent": "Lumen-Updater/1",
        "Accept": "application/vnd.github+json" if metadata else "application/octet-stream",
        "Accept-Encoding": "identity",
    }
    for attempt in range(2):
        try:
            response = opener.open(Request(url, headers=headers), timeout=15)
        except HTTPError as error:
            with error:
                if metadata and error.code == 404:
                    return None
                if error.code in (403, 429):
                    raise Failure("limited")
                if not metadata and attempt == 0 and error.code in (301, 302, 303, 307, 308):
                    url = error.headers.get("Location", "")
                    target = urlsplit(url)
                    verify(target.scheme == "https" and target.netloc in HOSTS)
                    continue
                raise Failure("unreachable")
        with response:
            verify(response.status == 200 and response.headers.get("Content-Encoding", "identity") == "identity")
            verify(int(response.headers.get("Content-Length", "0")) <= limit)
            data = bytearray()
            while time.monotonic() < deadline:
                part = response.read1(min(65536, limit + 1 - len(data)))
                if not part:
                    return bytes(data)
                data.extend(part)
                verify(len(data) <= limit)
            raise Failure("unreachable")


def check(current):
    raw = read(LATEST, 1024 * 1024, True)
    if raw is None:
        return {"state": "unpublished"}
    try:
        metadata = json.loads(raw)
        tag = metadata["tag_name"]
        name = tag[1:] if tag.startswith("v") else tag
        verify(metadata["draft"] is False and metadata["prerelease"] is False and version(name))
        if version(name) <= version(current):
            return {"state": "current"}
        verify(isinstance(metadata["assets"], list))
        assets = [a for a in metadata["assets"] if a.get("name") == ASSET]
        if not assets:
            return {"state": "incompatible", "release": name}
        asset, = assets
        size = asset["size"]
        verify(type(size) is int and 0 < size <= MAX_DOWNLOAD and asset["state"] == "uploaded")
        url = DOWNLOAD + tag + "/" + ASSET
        verify(asset["browser_download_url"] == url and re.fullmatch(r"sha256:[0-9a-f]{64}", asset["digest"]))
        return {"state": "available", "release": name, "hash": asset["digest"][7:], "size": size, "url": url}
    except Exception:
        raise Failure("unverified")


def action(req):
    port = req.server.server_port
    host = "127.0.0.1" if port == 80 else "127.0.0.1:" + str(port)
    origin = "http://" + host
    h = req.headers
    if (req.client_address[0] != "127.0.0.1" or req.server.server_address[0] != "127.0.0.1"
            or h.get_all("Host") != [host] or h.get_all("X-Lumen-Update") != ["1"]
            or h.get_all("Sec-Fetch-Site") not in (None, ["same-origin"])
            or h.get_all("Origin") not in (None, [origin]) or "Transfer-Encoding" in h
            or h.get_all("Content-Length") not in (None, ["0"])):
        return
    if req.command == "GET" and req.path == "/api/updates":
        return "status"
    if req.command != "POST" or h.get("Origin") != origin:
        return
    if req.path == "/api/updates/check":
        return "check"
    if (req.path == "/api/updates/install" and version(h.get("X-Lumen-Version"))
            and re.fullmatch(r"[a-f0-9]{64}", h.get("X-Lumen-Digest", ""))
            and len(h.get_all("X-Lumen-Version")) == len(h.get_all("X-Lumen-Digest")) == 1):
        return "install"


class Updater:
    def __init__(self, root, base, prepare):
        self.root, self.base, self.prepare = root, base, prepare
        self.lock = threading.Lock()
        self.current, files, self.slot = installed(root, base)
        if files:
            prepare(files)()

    def run(self, task, headers):
        if task == "status":
            return {"state": "ready"}
        result = check(self.current["version"])
        url = result.pop("url", None)
        if task == "check":
            return result
        if (result["state"] != "available" or headers["X-Lumen-Version"] != result["release"]
                or headers["X-Lumen-Digest"] != result["hash"]):
            return {"state": "changed"}
        data = read(url, result["size"])
        verify(len(data) == result["size"] and digest(data) == result["hash"])
        try:
            info, files = unpack(data)
            verify(info["version"] == result["release"])
            activate = self.prepare(files)
        except Exception:
            raise Failure("unverified")
        disk, _, slot = installed(self.root, self.base)
        if any(disk[field] != self.current[field] for field in ("version", "build")):
            return {"state": "changed"}
        try:
            self.slot = persist(self.root, slot, data, result["hash"])
        except Exception:
            raise Failure("storage")
        activate()
        self.current = dict(info, recovered=False)
        return {"state": "installed"}

    def handle(self, req):
        task = action(req)
        if not task:
            req.send_error(403)
            return
        if self.lock.acquire(blocking=False):
            try:
                result = self.run(task, req.headers)
            except Failure as error:
                result = {"state": str(error)}
            except Exception:
                result = {"state": "unreachable"}
            finally:
                current = self.current
                self.lock.release()
        else:
            current, result = self.current, {"state": "busy"}
        data = json.dumps({**current, **result}).encode()
        req.send_response(200)
        req.send_header("Cache-Control", "no-store")
        req.send_header("Content-Type", "application/json")
        req.send_header("Content-Length", str(len(data)))
        req.send_header("X-Content-Type-Options", "nosniff")
        req.end_headers()
        req.wfile.write(data)
