"""The presentation-only host must serve every entry Workbox requests."""

import importlib.util
import threading
from http.client import HTTPConnection
from pathlib import Path

import pytest

script = Path(__file__).resolve().parents[2] / "scripts" / "demo.py"
spec = importlib.util.spec_from_file_location("demo_launcher", script)
launcher = importlib.util.module_from_spec(spec)
spec.loader.exec_module(launcher)


def test_presentation_host_serves_shell_and_precache_without_api(tmp_path, monkeypatch):
    monkeypatch.setattr(launcher, "DIST", tmp_path)
    (tmp_path / "index.html").write_text("<div id='root'></div>")
    (tmp_path / "assets").mkdir()
    (tmp_path / "assets" / "main.js").write_text("export {}")
    (tmp_path / "sw.js").write_text("self.skipWaiting()")
    (tmp_path / ".release").write_text("private")
    with launcher.ThreadingHTTPServer(("127.0.0.1", 0), launcher.Gateway) as server:
        thread = threading.Thread(
            target=server.serve_forever, kwargs={"poll_interval": 0.02}
        )
        thread.start()
        try:
            for url, expected in [
                ("/present?short", 200),
                ("/index.html", 200),
                ("/sw.js", 200),
                ("/assets/main.js", 200),
                ("/assets/missing.js", 404),
                ("/.release", 404),
                ("/api/v1/health", 503),
            ]:
                client = HTTPConnection("127.0.0.1", server.server_port, timeout=3)
                client.request("GET", url)
                response = client.getresponse()
                assert response.status == expected, url
                if url.endswith(".js") and expected == 200:
                    assert "javascript" in response.getheader("Content-Type")
                response.read()
                client.close()
        finally:
            server.shutdown()
            thread.join()


def test_rejects_an_incomplete_or_outdated_production_build(tmp_path, monkeypatch):
    monkeypatch.setattr(launcher, "DIST", tmp_path)
    monkeypatch.setattr(launcher, "fingerprint", lambda: "current")
    (tmp_path / "assets").mkdir()
    for file in ["index.html", "assets/terminal.js", "assets/islandExperience.js"]:
        (tmp_path / file).touch()
    (tmp_path / "sw.js").write_text('url:"assets/PresentPage-A1.js"')
    (tmp_path / ".release").write_text("old")
    with pytest.raises(ValueError, match="Incomplete"):
        launcher.check_build()
    (tmp_path / "assets/PresentPage-A1.js").touch()
    with pytest.raises(ValueError, match="changed"):
        launcher.check_build()
    (tmp_path / ".release").write_text("current")
    launcher.check_build()
