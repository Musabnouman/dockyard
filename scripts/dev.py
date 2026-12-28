# /// script
# requires-python = ">=3.12"
# ///
"""Start Dockyard for development with one command, on Windows, macOS or Linux.

    uv run scripts/dev.py              live reload: save a file and the page updates itself
    uv run scripts/dev.py --built      like production: the API serves the finished pages
    uv run scripts/dev.py --e2e        like --built, on a fresh throwaway database (browser tests)
    uv run scripts/dev.py --services   only the database and the sign-in provider (API tests)

The first two also take --fresh: throw the local data away and start with the demo company again.

Needs Docker, uv and Node.js. Dockyard is always at http://127.0.0.1:8000. Safe to run again.
The Kubernetes cluster (scripts/cluster.py) is needed only for work on deployments, and
scripts/check.py runs all the tests.
"""

import argparse
import atexit
import ctypes
import os
import secrets
import shutil
import socket
import subprocess
import sys
import time
import urllib.request
import webbrowser
from collections.abc import Callable
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
API, WEB = ROOT / "api", ROOT / "web"
PYTHON = API / ".venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
ENV_FILE = API / ".env"
# The cluster (scripts/cluster.py) uses the same one, so that either sign-in provider works.
CLIENT_SECRET_FILE = Path.home() / ".dockyard" / "oidc-client-secret"

DISCOVERY = "/.well-known/openid-configuration"
SIGN_IN_PROVIDER = "http://localhost:8080/dex"
SIGN_IN_PROVIDER_DIRECT = "http://127.0.0.1:8080/dex"
DATABASE = "postgresql+psycopg://dockyard:{password}@127.0.0.1:15432/{name}"
WELCOME = """
Dockyard is ready: http://127.0.0.1:8000

  alice@example.com   developer in Payments, viewer in Mobile
  bob@example.com     maintainer of Search, developer in Platform, viewer in Checkout
  carol@example.com   platform admin: sees and changes every team
  dave@example.com    developer in Payments, viewer in Search and Mobile
  eve@example.com     has an account but is in no team, so Dockyard refuses it

The password is dockyard-demo for all of them. Press Ctrl+C to stop.
"""


def run(*command: str | Path, **options) -> None:
    subprocess.run([str(part) for part in command], check=True, **options)


# Something that runs on this computer answers in milliseconds. Windows takes two seconds to say
# that nobody is there, so do not wait for that.
PATIENCE = 0.5


def ignore_clicks() -> None:
    """Keep a click into the window from freezing Dockyard.

    A click into a Windows console selects text, and until somebody presses a key, every program
    that prints there stands still. This switches selecting off, and on again when we stop.
    """
    if os.name != "nt":
        return
    windows = ctypes.windll.kernel32
    keyboard, mode = windows.GetStdHandle(-10), ctypes.c_ulong()
    if windows.GetConsoleMode(keyboard, ctypes.byref(mode)):  # 0 means: not a console window
        atexit.register(windows.SetConsoleMode, keyboard, mode)
        windows.SetConsoleMode(keyboard, (mode.value | 0x80) & ~0x40)  # 0x40: "quick edit"


def answers(url: str) -> bool:
    try:
        # No proxy: these are addresses on this computer.
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        return opener.open(url, timeout=PATIENCE).status == 200
    except OSError:
        return False


def client_secret() -> str:
    """What Dockyard shows the sign-in provider to prove who it is. Made once per computer."""
    if not CLIENT_SECRET_FILE.exists():
        CLIENT_SECRET_FILE.parent.mkdir(mode=0o700, exist_ok=True)
        CLIENT_SECRET_FILE.touch(mode=0o600)
        CLIENT_SECRET_FILE.write_text(secrets.token_hex(32))
    return CLIENT_SECRET_FILE.read_text().strip()


def prepare_settings() -> dict[str, str]:
    """Fill in whatever api/.env lacks. Every laptop gets its own random secrets."""
    lines = ENV_FILE.read_text().splitlines() if ENV_FILE.exists() else []
    settings = dict(line.split("=", 1) for line in lines if "=" in line)
    if "DOCKYARD_DATABASE_URL" in settings:
        password = urlsplit(settings["DOCKYARD_DATABASE_URL"]).password
    else:
        password = secrets.token_hex(24)
    defaults = {
        "DOCKYARD_DATABASE_URL": DATABASE.format(password=password, name="dockyard"),
        "DOCKYARD_TEST_DATABASE_URL": DATABASE.format(password=password, name="dockyard_test"),
        "DOCKYARD_SESSION_SECRET": secrets.token_hex(32),
        "DOCKYARD_OIDC_CLIENT_SECRET": client_secret(),
    }
    missing = {name: value for name, value in defaults.items() if name not in settings}
    if missing:
        lines += [f"{name}={value}" for name, value in missing.items()]
        ENV_FILE.touch(mode=0o600)
        ENV_FILE.write_text("\n".join(lines) + "\n")
    return {**settings, **missing, "DOCKYARD_DB_PASSWORD": password}


def compose(*arguments: str, settings: dict[str, str], **options) -> None:
    run(
        "docker",
        "compose",
        *arguments,
        cwd=ROOT,
        env={**os.environ, **settings},
        **options,
    )


def start_services(settings: dict[str, str]) -> bool:
    """Start the containers and wait until they are healthy. True if we started the provider."""
    # A running cluster already has a sign-in provider on the same port.
    provider_needed = not any(
        answers(address + DISCOVERY) for address in (SIGN_IN_PROVIDER_DIRECT, SIGN_IN_PROVIDER)
    )
    services = ["db", "sign-in"] if provider_needed else ["db"]
    compose("up", "--detach", "--wait", *services, settings=settings)
    return provider_needed


def sql(statement: str, settings: dict[str, str]) -> str:
    psql = [
        "exec",
        "-T",
        "db",
        "psql",
        "-U",
        "dockyard",
        "-d",
        "postgres",  # nobody can drop the database they are connected to
        "-tAqc",
        statement,
    ]
    done = subprocess.run(
        ["docker", "compose", *psql],
        cwd=ROOT,
        env={**os.environ, **settings},
        check=True,
        capture_output=True,
        text=True,
    )
    return done.stdout.strip()


def create_database(name: str, settings: dict[str, str]) -> None:
    if sql(f"SELECT 1 FROM pg_database WHERE datname = '{name}'", settings) != "1":
        sql(f"CREATE DATABASE {name}", settings)


def empty_database(name: str, settings: dict[str, str]) -> None:
    sql(f"DROP DATABASE IF EXISTS {name} WITH (FORCE)", settings)
    create_database(name, settings)


def test_services() -> None:
    """The database and the sign-in provider, which stay on until somebody stops them."""
    settings = prepare_settings()
    start_services(settings)
    create_database("dockyard_test", settings)


def install_python_packages() -> None:
    """Exactly the versions in the lock file, checked against their hashes."""
    if not PYTHON.exists():
        run("uv", "venv", "--python", "3.12", API / ".venv")
    # Say where to. This script has an environment of its own, and uv would take that one.
    sync = ("uv", "pip", "sync", "-q", "--python", PYTHON, "--require-hashes")
    run(*sync, "requirements-dev.txt", cwd=API)


def install_web_packages() -> None:
    lock, installed = (
        WEB / "package-lock.json",
        WEB / "node_modules" / ".package-lock.json",
    )
    if not installed.exists() or installed.stat().st_mtime < lock.stat().st_mtime:
        run(shutil.which("npm"), "ci", "--no-audit", "--no-fund", cwd=WEB)


def assert_ready(*tools: str) -> None:
    """Say what is missing now, not after ten minutes."""
    if missing := [tool for tool in tools if shutil.which(tool) is None]:
        sys.exit(f"Please install first: {', '.join(missing)}. README.md says how.")
    if "docker" in tools:
        ask = ["docker", "version", "--format", "{{.Server.Version}}"]
        answer = subprocess.run(ask, check=False, capture_output=True, text=True)
        if answer.returncode != 0:
            sys.exit(
                f"Docker does not answer:\n  {answer.stderr.strip()}\n"
                "On Windows and macOS, open Docker Desktop and wait until it is ready."
            )


def assert_free(port: int) -> None:
    with socket.socket() as probe:
        probe.settimeout(PATIENCE)
        if probe.connect_ex(("127.0.0.1", port)) == 0:
            sys.exit(f"Port {port} is already in use. Is Dockyard already running?")


def start_dockyard(built: bool, env: dict[str, str]) -> list[subprocess.Popen]:
    uvicorn = [PYTHON, "-m", "uvicorn", "dockyard_api.main:create_app", "--factory"]
    if built:
        run(shutil.which("npm"), "run", "build", cwd=WEB)
        env = {**env, "DOCKYARD_WEB_DIR": str(WEB / "dist")}
        return [start([*uvicorn, "--port", "8000"], cwd=API, env=env)]
    # The page server (Vite) takes the usual address and passes API calls on to port 8001, so
    # cookies and the sign-in callback work exactly as they do in production.
    vite = ["node", "node_modules/vite/bin/vite.js"]
    return [
        start([*uvicorn, "--port", "8001", "--reload", "--reload-dir", "src"], cwd=API, env=env),
        start(vite, cwd=WEB, env=env),
    ]


def start(command: list[str | Path], **options) -> subprocess.Popen:
    # Without a keyboard, so that Ctrl+C is the only key that does something.
    return subprocess.Popen(command, stdin=subprocess.DEVNULL, **options)


def stop(process: subprocess.Popen) -> None:
    """Stop a program together with the helpers it started."""
    if process.poll() is None and os.name == "nt":
        subprocess.run(
            ["taskkill", "/T", "/F", "/PID", str(process.pid)],
            check=False,
            capture_output=True,
        )
    elif process.poll() is None:
        process.terminate()
    process.wait()


def main() -> None:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    mode = parser.add_mutually_exclusive_group()
    for name in ("built", "e2e", "services"):
        mode.add_argument(f"--{name}", action="store_true")
    parser.add_argument("--fresh", action="store_true")
    options = parser.parse_args()
    if options.fresh and (options.e2e or options.services):
        parser.error("--fresh is for the live and the built mode")

    ignore_clicks()
    if options.services:
        assert_ready("docker", "uv")
        test_services()
        print("The database and the sign-in provider are running.")
        return

    assert_ready("docker", "uv", "node", "npm")
    settings = prepare_settings()
    built = options.built or options.e2e
    ports = [8000] if built else [8000, 8001]  # the API has the last one
    for port in ports:
        assert_free(port)
    we_started_the_provider = start_services(settings)
    create_database("dockyard_test", settings)
    env = {
        **os.environ,
        "PYTHONPATH": "src",
        # The API talks to the sign-in provider on this computer, never through a proxy.
        "NO_PROXY": ",".join(filter(None, [os.environ.get("NO_PROXY"), "localhost,127.0.0.1"])),
    }
    if answers(SIGN_IN_PROVIDER_DIRECT + DISCOVERY):
        # Windows looks for "localhost" at its IPv6 address first and loses two seconds on every
        # connection. The API can skip that; the cluster's provider only knows the name.
        env["DOCKYARD_OIDC_INTERNAL_URL"] = SIGN_IN_PROVIDER_DIRECT
    if options.e2e:
        empty_database("dockyard_e2e", settings)
        env["DOCKYARD_DATABASE_URL"] = DATABASE.format(
            password=settings["DOCKYARD_DB_PASSWORD"], name="dockyard_e2e"
        )
    if options.fresh:
        empty_database("dockyard", settings)

    install_python_packages()
    install_web_packages()
    processes = start_dockyard(built, env)
    try:
        run(PYTHON, "-m", "alembic", "upgrade", "head", cwd=API, env=env)
        run(
            PYTHON,
            "-m",
            "dockyard_api.seed",
            cwd=API,
            env=env,
            stdout=subprocess.DEVNULL,
        )
        # First the API at its own port: asked for it too early, the page server prints errors.
        for address in (
            f"http://127.0.0.1:{ports[-1]}/api/version",
            "http://127.0.0.1:8000/",
        ):
            while not answers(address):
                if any(process.poll() is not None for process in processes):
                    sys.exit("Dockyard stopped while starting; the reason is printed above.")
                time.sleep(0.2)
        print(WELCOME, flush=True)
        if sys.stdout.isatty():  # started by a person, not by a test
            webbrowser.open("http://127.0.0.1:8000")
        while all(process.poll() is None for process in processes):
            time.sleep(0.5)
    except KeyboardInterrupt:
        print("Stopping.")
    finally:
        for process in processes:
            stop(process)
        if we_started_the_provider:
            # Frees port 8080 for the cluster. The database keeps running for the tests.
            compose("stop", "sign-in", settings=settings, capture_output=True)


def politely(main: Callable[[], None]) -> None:
    """Run a script. If something goes wrong, its reason is the last thing one reads."""
    try:
        main()
    except KeyboardInterrupt:
        sys.exit("Stopped.")
    except subprocess.CalledProcessError as error:  # the program itself has said what is wrong
        sys.exit(f"\nThis did not work: {' '.join(map(str, error.cmd[:4]))} ...")


if __name__ == "__main__":
    politely(main)
