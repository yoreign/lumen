"""Serve the rehearsal build through the isolated Python launcher on a disposable port."""
import json
import runpy
import sys
from pathlib import Path

app = runpy.run_path("launch/serve.py")
updates = app["updates"]
release = json.loads(Path("test-release.json").read_bytes())
assert release["name"] == updates.ASSET
data = Path(updates.ASSET).read_bytes()
tag = "v" + release["version"]
url = updates.DOWNLOAD + tag + "/" + updates.ASSET


def remote(target, limit, metadata=False):
    if metadata:
        assert target == updates.LATEST
        print("Fixture release check", flush=True)
        return json.dumps({
            "draft": False,
            "prerelease": False,
            "tag_name": tag,
            "assets": [{
                "name": updates.ASSET, "state": "uploaded", "size": len(data),
                "digest": release["digest"], "browser_download_url": url,
            }],
        }).encode()
    assert target == url and len(data) <= limit
    print("Fixture download", flush=True)
    return data


# Only the upstream transport changes. No URL overrides in the distributed launcher.
updates.read = remote
with app["LocalServer"]((app["HOST"], int(sys.argv[1])), app["Handler"]) as server:
    server.load(app["ROOT"])
    print(f"Lumen is ready at http://127.0.0.1:{server.server_port}/", flush=True)
    server.serve_forever()
