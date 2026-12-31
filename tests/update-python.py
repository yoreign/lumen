"""Called by tests/updates.mjs with a disposable, Node-written installation."""
from http.client import HTTPConnection
from pathlib import Path
from threading import Thread
import json
import runpy
import sys

app = runpy.run_path("launch/serve.py")
updates = app["updates"]
root = Path(sys.argv[1]).resolve()
data = (root / "next.gz").read_bytes()
assets = {
    "name": updates.ASSET, "state": "uploaded", "digest": "sha256:" + updates.digest(data),
    "browser_download_url": updates.DOWNLOAD + "v2.5.0/" + updates.ASSET, "size": len(data),
}
source = {"draft": False, "prerelease": False, "tag_name": "v2.5.0", "assets": [assets]}
calls = []


def remote(url, limit, metadata=False):
    calls.append(url)
    if metadata:
        assert url == updates.LATEST
        return json.dumps(source).encode()
    assert url == assets["browser_download_url"]
    return download


def get(path, method="GET", extra=None, status=200):
    headers = {"Origin": origin, "X-Lumen-Update": "1", "Sec-Fetch-Site": "same-origin"}
    headers.update(extra or {})
    client = HTTPConnection("127.0.0.1", server.server_port, timeout=3)
    try:
        client.request(method, path, headers=headers)
        result = client.getresponse()
        assert result.status == status, (path, result.status, status)
        raw = result.read()
        if status == 200 and path.startswith("/api/"):
            assert result.headers.get("Cache-Control") == "no-store"
            return json.loads(raw)
        return raw
    finally:
        client.close()


def install():
    return get("/api/updates/install", "POST", approved)


updates.read = remote
with app["LocalServer"](("127.0.0.1", 0), app["Handler"]) as server:
    server.load(root / "dist")
    origin = "http://127.0.0.1:" + str(server.server_port)
    thread = Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        assert get("/api/updates")["version"] == "2.4.0"
        assert b"2.4.0" in get("/")
        get("/private.lumen", status=404)
        get("/.lumen-update-v1-a", status=404)
        for extra in ({"Origin": "null"}, {"Host": "localhost"}, {"X-Lumen-Update": "2"},
                      {"Origin": "http://127.0.0.1:9"}, {"Sec-Fetch-Site": "cross-site"}):
            get("/api/updates/check", "POST", extra, status=403)
        get("/api/updates/check", status=403)
        get("/api/updates/install", "POST", status=403)
        assert not calls
        check = get("/api/updates/check", "POST")
        assert check["state"] == "available" and "url" not in check
        approved = {"X-Lumen-Digest": check["hash"], "X-Lumen-Version": check["release"]}
        with server.updater.lock:
            assert install()["state"] == "busy"
        source["draft"] = True
        assert install()["state"] == "unverified"
        source["draft"] = False
        source["assets"] = []
        assert install()["state"] == "changed"
        source["assets"] = [assets]
        download = data[:-1] + bytes([data[-1] ^ 1])
        assert install()["state"] == "unverified"
        assert b"2.4.0" in get("/")
        download = data
        assert install()["state"] == "installed"
        assert b"2.5.0" in get("/")
        assert b"2.4.0" in get("/assets/app-aaaaaaaaaaaaaaaaaa.js")
        assert get("/api/updates/check", "POST")["state"] == "current"
        server.load(root / "dist")
        assert b"2.5.0" in get("/")
        assert get("/api/updates")["recovered"] is False
    finally:
        server.shutdown()
        thread.join()
