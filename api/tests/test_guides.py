"""The guides for people are part of the program: what they promise has to be there."""

import re
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).parents[2]
NAMES = ["README.md", "CONTRIBUTING.md", "SECURITY.md", "CODE_OF_CONDUCT.md", "web/DESIGN.md"]
GUIDES = {name: (ROOT / name).read_text(encoding="utf-8") for name in NAMES}


def chapters(text: str) -> set[str]:
    """The addresses that GitHub gives to the headings."""
    headings = re.findall(r"^#+ (.+)$", text, re.MULTILINE)
    return {
        re.sub(r"[^\w -]", "", heading).strip().lower().replace(" ", "-") for heading in headings
    }


@pytest.mark.parametrize("name", NAMES)
def test_every_link_leads_somewhere(name: str) -> None:
    for link in re.findall(r"(?:\]\(|(?:src|srcset)=\")(?!https?://)([^)\"\s]+)", GUIDES[name]):
        path, _, chapter = link.partition("#")
        target = (ROOT / name).parent / path if path else ROOT / name
        assert target.exists(), link
        if chapter:
            assert chapter in chapters(target.read_text(encoding="utf-8")), link


@pytest.mark.parametrize("name", NAMES)
def test_every_file_it_names_exists(name: str) -> None:
    folders = [ROOT, (ROOT / name).parent, ROOT / "api", ROOT / "web" / "src"]
    for path in re.findall(r"`([\w.-]+(?:/[\w.-]+)*/(?:[\w.-]+\.\w+)?)`", GUIDES[name]):
        assert any((folder / path).exists() for folder in folders), path


def test_every_command_exists() -> None:
    used = re.findall(r"uv run scripts/(\w+)\.py([ \w-]*)", "\n".join(GUIDES.values()))
    known = {
        script: subprocess.run(
            [sys.executable, ROOT / "scripts" / f"{script}.py", "--help"],
            check=True,
            capture_output=True,
            text=True,
        ).stdout
        for script in {script for script, _ in used}
    }
    for script, options in used:
        for option in options.split():
            assert re.search(rf"(?<![\w-]){re.escape(option)}\b", known[script]), (script, option)


def test_the_first_change_can_still_be_made() -> None:
    said = r'open `([^`]+)`, replace the words "([^"]+)"'
    [(path, words)] = re.findall(said, GUIDES["CONTRIBUTING.md"])
    assert words in (ROOT / path).read_text(encoding="utf-8")
