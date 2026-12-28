# /// script
# requires-python = ">=3.12"
# ///
"""Test Dockyard. GitHub does the same, with this file, for every pull request.

    uv run scripts/check.py             everything, one after the other
    uv run scripts/check.py style       how the code is written, and that the pages fit the API
    uv run scripts/check.py api         the API and the backups, with a real database
    uv run scripts/check.py pages       the pages in a real browser, with a pretend API
    uv run scripts/check.py journeys    everything together, the way a person uses it

More than one name is fine. With --fix it first repairs what a program can repair: the format of
the code, and after a change in the API its description and the types that the pages use.

Needs Docker, uv, Node.js and Google Chrome.
"""

import argparse
import shutil
import subprocess
import sys
import time
from pathlib import Path

from dev import (
    API,
    PYTHON,
    ROOT,
    WEB,
    assert_free,
    assert_ready,
    ignore_clicks,
    install_python_packages,
    install_web_packages,
    test_services,
)

NPM = shutil.which("npm") or "npm"  # on Windows it is called npm.cmd
RUFF = (PYTHON, "-m", "ruff")


def works(*command: str | Path, folder: Path) -> bool:
    print("\n==>", Path(command[0]).stem, *command[1:], flush=True)
    return subprocess.run([str(part) for part in command], cwd=folder, check=False).returncode == 0


def repair() -> None:
    works(*RUFF, "check", "--fix", "--exit-zero", folder=ROOT)
    works(*RUFF, "format", folder=ROOT)
    works(PYTHON, "-m", "dockyard_api.contract", folder=API / "src")
    works(NPM, "run", "types", folder=WEB)
    works(NPM, "run", "fix", folder=WEB)


def style() -> bool:
    install_python_packages()
    install_web_packages()
    results = [
        works(PYTHON.with_name("zizmor"), "--offline", "--quiet", ".github", folder=ROOT),
        works(*RUFF, "check", folder=ROOT),
        works(*RUFF, "format", "--check", folder=ROOT),
        works(NPM, "run", "check", folder=WEB),
    ]
    return all(results)


def api() -> bool:
    install_python_packages()
    test_services()
    return works(PYTHON, "-m", "pytest", folder=API)


def pages() -> bool:
    install_web_packages()
    return works(NPM, "test", folder=WEB)


def journeys() -> bool:
    install_web_packages()
    return works(NPM, "run", "e2e", folder=WEB)


PARTS = {part.__name__: part for part in (style, api, pages, journeys)}


def main() -> None:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("parts", nargs="*", metavar="part", help=", ".join(PARTS))
    parser.add_argument("--fix", action="store_true")
    options = parser.parse_args()
    if unknown := set(options.parts) - PARTS.keys():
        parser.error(f"{', '.join(unknown)}: there are only {', '.join(PARTS)}")
    chosen = options.parts or list(PARTS)

    assert_ready("uv", "node", "npm", *(["docker"] if {"api", "journeys"} & set(chosen) else []))
    if "journeys" in chosen:
        assert_free(8000)
    ignore_clicks()
    if options.fix:
        install_python_packages()
        install_web_packages()
        repair()

    results = {}
    for name in chosen:
        started = time.monotonic()
        results[name] = PARTS[name](), time.monotonic() - started
    print()
    for name, (good, seconds) in results.items():
        print(f"{name:10} {'ok    ' if good else 'FAILED'} {seconds:5.0f} s")
    if not all(good for good, _ in results.values()):
        sys.exit(1)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        sys.exit("Stopped.")
