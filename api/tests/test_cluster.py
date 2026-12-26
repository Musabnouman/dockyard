"""scripts/cluster.py and the files in gitops/ have to agree with each other. No cluster needed."""

import re
import sys
from pathlib import Path

import pytest

from dockyard_api import __version__

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
import cluster

FILES = [path.read_text(encoding="utf-8") for path in (ROOT / "gitops").rglob("*.yaml")]


def test_every_image_the_cluster_runs_is_pinned_and_copied_into_it():
    used = {
        image for text in FILES for image in re.findall(r"^\s+image: (\S+)", text, re.MULTILINE)
    }
    assert "postgres:18.7-alpine" in used  # otherwise the search above finds nothing
    assert used - {"dockyard"} <= cluster.POD_IMAGES.keys()  # "dockyard" is built, not downloaded


def test_development_uses_the_same_images_as_the_cluster():
    compose = (ROOT / "compose.yaml").read_text(encoding="utf-8")
    pinned = dict(re.findall(r"image: (\S+)@sha256:(\w{64})", compose))
    assert len(pinned) == 2
    assert pinned.items() <= cluster.POD_IMAGES.items()


def test_the_cluster_runs_the_version_of_this_code():
    settings = (cluster.WORKLOAD / "kustomization.yaml").read_text(encoding="utf-8")
    assert re.search(r"newTag: (\S+)", settings)[1] == __version__


def test_nothing_in_the_cluster_needs_a_key_to_read_the_repository():
    addresses = {url for text in FILES for url in re.findall(r"repoURL: (\S+)", text)}
    assert addresses and all(url.startswith("https://") for url in addresses)


@pytest.mark.parametrize(
    ("short", "full"),
    [
        ("postgres:18", "docker.io/library/postgres:18"),
        ("dexidp/dex:v2", "docker.io/dexidp/dex:v2"),
        ("ghcr.io/stefanprodan/podinfo:7", "ghcr.io/stefanprodan/podinfo:7"),
        ("localhost:5000/mine:1", "localhost:5000/mine:1"),
    ],
)
def test_the_cluster_calls_images_by_their_full_name(short: str, full: str):
    assert cluster.full_name(short) == full


def test_the_list_of_backups_is_newest_first_and_only_backups(tmp_path, monkeypatch):
    monkeypatch.setattr(cluster, "BACKUPS", tmp_path)
    old = "dockyard-2026-12-24T09-07-04Z-7-teams-31-people.sql.gz"
    new = "dockyard-2026-12-25T10-07-03Z-6-teams-12-people.sql.gz"
    for name in (old, new, ".backup-29448.part", "notes.txt", "dockyard-copy.sql.gz"):
        (tmp_path / name).touch()
    assert [match[0] for match in cluster.backups()] == [new, old]
    assert [(match[2], match[3]) for match in cluster.backups()] == [("6", "12"), ("7", "31")]


def test_no_folder_means_no_backups(tmp_path, monkeypatch):
    monkeypatch.setattr(cluster, "BACKUPS", tmp_path / "not-yet")
    assert cluster.backups() == []
