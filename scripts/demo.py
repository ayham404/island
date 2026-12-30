"""Local ISLAND launcher. Python is the only runtime needed for the prepared slides."""

import argparse
import hashlib
import http.client
import json
import mimetypes
import os
import re
import secrets
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
FRONT = ROOT / "frontend"
BACK = ROOT / "backend"
DIST = FRONT / "dist"
NAME = hashlib.sha256(str(ROOT).lower().encode()).hexdigest()[:16]
RUNTIME = Path(tempfile.gettempdir()) / ("island-" + NAME)
SESSION = RUNTIME / "session"
VENV = BACK / (".venv-win" if os.name == "nt" else ".venv")
VENV_PY = VENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
ROUTES = {
    "/",
    "/present",
    "/film",
    "/terminal",
    "/dashboard",
    "/last-seat",
    "/rescue",
    "/recovery",
    "/crash-test",
}


def python():
    if os.getenv("ISLAND_PYTHON"):
        return os.environ["ISLAND_PYTHON"]
    if VENV_PY.is_file():
        return str(VENV_PY)
    alternative = BACK / ".venv" / "Scripts" / "python.exe"
    return str(alternative) if alternative.is_file() else sys.executable


def check_build():
    required = [
        "index.html",
        "sw.js",
        "assets/terminal.js",
        "assets/islandExperience.js",
    ]
    if not all((DIST / path).is_file() for path in required):
        raise ValueError("Missing release build. Run PREPARE-DEMO.bat while online.")
    worker = (DIST / "sw.js").read_text(encoding="utf-8")
    files = re.findall(r'url:"([^"]+)"', worker)
    if not files or any(not (DIST / path.lstrip("/")).is_file() for path in files):
        raise ValueError("Incomplete offline cache. Run PREPARE-DEMO.bat.")
    if not any("PresentPage-" in path for path in files):
        raise ValueError("Old presentation build. Run PREPARE-DEMO.bat.")
    if not (DIST / ".release").is_file():
        raise ValueError(
            "Unverified build. Run PREPARE-DEMO.bat to prepare this release."
        )
    if (DIST / ".release").read_text() != fingerprint():
        raise ValueError("The code changed since the build. Run PREPARE-DEMO.bat.")


def fingerprint():
    digest = hashlib.sha256()
    sources = [
        FRONT / name for name in ("index.html", "package-lock.json", "vite.config.ts")
    ]
    for folder in ("src", "public"):
        sources.extend(p for p in (FRONT / folder).rglob("*") if p.is_file())
    for path in sorted(sources, key=lambda p: p.as_posix()):
        digest.update(path.relative_to(FRONT).as_posix().encode())
        digest.update(path.read_bytes())
    return digest.hexdigest()


def prepare(slides_only):
    npm = shutil.which("npm.cmd" if os.name == "nt" else "npm")
    if not npm:
        raise ValueError(
            "Install Node.js 24 LTS with npm 11, then rerun PREPARE-DEMO.bat."
        )
    if not slides_only:
        if not VENV_PY.exists():
            subprocess.run([sys.executable, "-m", "venv", str(VENV)], check=True)
        subprocess.run(
            [str(VENV_PY), "-m", "pip", "install", "-r", "requirements.txt"],
            cwd=BACK,
            check=True,
        )
    subprocess.run(
        [npm, "ci", "--prefer-offline", "--no-audit", "--no-fund"],
        cwd=FRONT,
        check=True,
    )
    subprocess.run([npm, "run", "build"], cwd=FRONT, check=True)
    (DIST / ".release").write_text(fingerprint())
    check_build()
    print("Release ready. Use START-PRESENTATION.bat or START-ISLAND.bat.")


def port(value):
    number = int(value)
    if not 1 <= number <= 65535:
        raise ValueError("Ports must be between 1 and 65535.")
    return number


def free(number):
    with socket.socket() as listener:
        try:
            listener.bind(("127.0.0.1", number))
        except OSError:
            return False
        return True


def health(number):
    connection = http.client.HTTPConnection("127.0.0.1", number, timeout=1)
    try:
        connection.request("GET", "/api/v1/health")
        response = connection.getresponse()
        return response.status == 200 and json.loads(response.read()) == {
            "status": "ok"
        }
    except (OSError, ValueError, http.client.HTTPException):
        return False
    finally:
        connection.close()


class Gateway(SimpleHTTPRequestHandler):
    """Serve only the local build. Forward same-origin API requests in full mode."""

    backend = None

    def __init__(self, *args):
        super().__init__(*args, directory=str(DIST))

    def do_GET(self):
        if urlsplit(self.path).path.startswith("/api/"):
            return self.proxy()
        super().do_GET()

    def send_head(self):
        path = urlsplit(self.path).path
        if path.rstrip("/") in ROUTES or path in ("/", "/index.html"):
            self.path = "/index.html"
        elif not path.startswith(
            (
                "/assets/",
                "/icon",
                "/sw.js",
                "/workbox-",
                "/registerSW.js",
                "/manifest.webmanifest",
            )
        ):
            return self.send_error(404)
        return super().send_head()

    def proxy(self):
        if not self.backend or not self.path.startswith("/api/v1/"):
            return self.send_error(503, "Backend unavailable")
        origin = self.headers.get("Origin")
        if origin and origin != f"http://127.0.0.1:{self.server.server_port}":
            return self.send_error(403)
        size = int(self.headers.get("Content-Length", "0"))
        if not 0 <= size <= 2_000_000:
            return self.send_error(413)
        headers = {
            key: self.headers[key]
            for key in ("Content-Type", "Authorization", "Cookie", "Accept")
            if key in self.headers
        }
        client = http.client.HTTPConnection("127.0.0.1", self.backend, timeout=10)
        try:
            client.request(self.command, self.path, self.rfile.read(size), headers)
            response = client.getresponse()
            body = response.read()
            self.send_response(response.status)
            for name, value in response.getheaders():
                if name.lower() in {
                    "content-type",
                    "set-cookie",
                    "www-authenticate",
                    "retry-after",
                }:
                    self.send_header(name, value)
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        except (OSError, http.client.HTTPException):
            self.send_error(503, "Backend unavailable")
        finally:
            client.close()

    do_POST = do_DELETE = do_PUT = proxy

    def log_message(self, *args):
        pass


def spawn_backend(number):
    executable = python()
    probe = subprocess.run(
        [executable, "-c", "import uvicorn,fastapi,sqlalchemy"],
        capture_output=True,
        check=False,
    )
    if probe.returncode:
        raise ValueError("Backend dependencies missing. Run PREPARE-DEMO.bat.")
    if not free(number):
        raise ValueError(
            f"Backend port {number} is occupied. Set ISLAND_BACKEND_PORT to another port."
        )
    process = subprocess.Popen(
        [
            executable,
            "-m",
            "uvicorn",
            "app.main:app",
            "--host",
            "127.0.0.1",
            "--port",
            str(number),
        ],
        cwd=BACK,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    try:
        for _ in range(120):
            if process.poll() is not None:
                break
            if health(number):
                return process
            time.sleep(0.15)
        raise ValueError("Backend failed to start. Check the database path and port.")
    except BaseException:
        stop_child(process)
        raise


def stop_child(process):
    if process and process.poll() is None:
        process.terminate()
        try:
            process.wait(timeout=6)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()


def serve(directory, frontend, backend):
    process = None
    try:
        mimetypes.add_type("text/javascript", ".js")
        mimetypes.add_type("font/woff2", ".woff2")
        Gateway.backend = backend
        with ThreadingHTTPServer(("127.0.0.1", frontend), Gateway) as server:
            server.timeout = 0.25
            if backend:
                process = spawn_backend(backend)
            (directory / "ready").touch()
            while not (directory / "stop").exists():
                server.handle_request()
    except (OSError, ValueError) as exc:
        (directory / "error").write_text(str(exc), encoding="utf-8")
    finally:
        stop_child(process)
        (directory / "done").touch()


def stop():
    if not SESSION.exists():
        print("No ISLAND launcher running.")
        return
    directory = RUNTIME / SESSION.read_text().strip()
    if not (directory / "done").exists():
        (directory / "stop").touch()
        for _ in range(100):
            if (directory / "done").exists():
                break
            time.sleep(0.1)
        else:
            raise ValueError(
                "Launcher did not respond. No unrelated process was stopped."
            )
    SESSION.unlink(missing_ok=True)
    print("ISLAND stopped.")


def launch(args):
    check_build()
    frontend = port(os.getenv("ISLAND_FRONTEND_PORT", "4173"))
    backend = None
    if args.mode == "full":
        backend = port(os.getenv("ISLAND_BACKEND_PORT", "8000"))
        if backend == 8000 and not free(backend):
            backend = 8010
        if backend == frontend:
            raise ValueError("Use distinct frontend and backend ports.")
        os.environ["ISLAND_ADMIN_TOKEN"] = os.getenv(
            "ISLAND_ADMIN_TOKEN"
        ) or secrets.token_urlsafe(32)
        os.environ["ISLAND_OPERATOR_CODE"] = os.getenv(
            "ISLAND_OPERATOR_CODE"
        ) or secrets.token_urlsafe(18)
        if os.environ["ISLAND_ADMIN_TOKEN"] == os.environ["ISLAND_OPERATOR_CODE"]:
            raise ValueError("Use different administrator and operator credentials.")
    if not free(frontend):
        raise ValueError(
            f"Port {frontend} is busy. Stop your previous launch or choose ISLAND_FRONTEND_PORT."
        )
    RUNTIME.mkdir(exist_ok=True)
    directory = Path(tempfile.mkdtemp(dir=RUNTIME))
    try:
        with SESSION.open("x") as marker:
            marker.write(directory.name)
    except FileExistsError:
        raise ValueError(
            "Run STOP-ISLAND.bat before starting another session."
        ) from None
    flags = (
        {"creationflags": subprocess.CREATE_NO_WINDOW}
        if os.name == "nt"
        else {"start_new_session": True}
    )
    try:
        worker = subprocess.Popen(
            [
                sys.executable,
                str(Path(__file__).resolve()),
                "serve",
                str(directory),
                str(frontend),
                str(backend or 0),
            ],
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            **flags,
        )
        for _ in range(250):
            if (directory / "ready").exists():
                break
            if (directory / "error").is_file():
                raise ValueError((directory / "error").read_text(encoding="utf-8"))
            if worker.poll() is not None:
                raise ValueError("Launcher exited before the application was ready.")
            time.sleep(0.1)
        else:
            raise ValueError("Timed out starting ISLAND.")
        route = (
            "/present?short"
            if args.short
            else "/present"
            if not backend
            else "/dashboard"
        )
        url = f"http://127.0.0.1:{frontend}{route}"
        connection = http.client.HTTPConnection("127.0.0.1", frontend, timeout=5)
        connection.request("GET", route)
        response = connection.getresponse()
        if response.status != 200 or b'id="root"' not in response.read():
            raise ValueError("Cannot load the application shell.")
        connection.close()
        if backend:
            print(
                f"Backend ready on {backend}. Operator code for Command Center Live: {os.environ['ISLAND_OPERATOR_CODE']}"
            )
            if args.demo:
                command = [
                    python(),
                    "-m",
                    "app.demo",
                    args.demo,
                    "--port",
                    str(backend),
                ]
                if args.reset:
                    command.append("--reset")
                if args.owner:
                    command.extend(["--owner", args.owner])
                subprocess.run(command, cwd=BACK, check=True)
        print(f"Ready at {url}")
        if not args.no_open:
            webbrowser.open(url)
    except BaseException:
        (directory / "stop").touch()
        SESSION.unlink(missing_ok=True)
        raise


def main():
    if sys.argv[1:2] == ["serve"]:
        serve(Path(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4]) or None)
        return
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=["prepare", "present", "full", "stop"])
    parser.add_argument("--slides-only", action="store_true")
    parser.add_argument("--short", action="store_true")
    parser.add_argument("--no-open", action="store_true")
    parser.add_argument("--demo", choices=["last-seat", "two-terminals", "branches"])
    parser.add_argument("--reset", action="store_true")
    parser.add_argument("--owner", choices=["A", "B"])
    args = parser.parse_args()
    if (
        args.reset
        and not args.demo
        or args.owner
        and (not args.reset or args.demo != "last-seat")
    ):
        parser.error("Use --demo last-seat --reset --owner B to reverse ownership.")
    if args.demo and args.mode != "full":
        parser.error("Enrollment requires full mode.")
    if args.mode == "prepare":
        prepare(args.slides_only)
    elif args.mode == "stop":
        stop()
    else:
        launch(args)


if __name__ == "__main__":
    try:
        main()
    except (
        ValueError,
        OSError,
        subprocess.CalledProcessError,
        http.client.HTTPException,
    ) as error:
        sys.exit(f"ISLAND: {error}")
