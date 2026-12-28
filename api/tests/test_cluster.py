"""scripts/cluster.py and the files in gitops/ have to agree with each other. No cluster needed."""

import re
import subprocess
import sys
from collections.abc import Callable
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


def test_argo_cd_takes_redis_from_the_same_list():
    values = (ROOT / "platform" / "argocd" / "values.yaml").read_text(encoding="utf-8")
    repository, tag = re.search(r"repository: (\S+)\n +tag: (\S+)", values).groups()
    assert f"{repository}:{tag}" in map(cluster.full_name, cluster.POD_IMAGES)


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


def test_every_app_is_in_the_list_that_argo_cd_reads():
    apps = ROOT / "gitops" / "apps"
    listed = re.findall(r"^  - (\S+)", (apps / "kustomization.yaml").read_text(), re.MULTILINE)
    assert set(listed) | {"kustomization.yaml"} == {path.name for path in apps.iterdir()}


def test_a_cluster_from_a_copy_of_dockyard_follows_the_copy():
    assert cluster.root_application(*cluster.ORIGINAL) == (ROOT / "gitops/root.yaml").read_text()
    root = cluster.root_application("https://github.com/you/dockyard.git", "my-idea")
    assert re.findall(r"(?:repoURL|value): (https:\S+)", root) == [
        "https://github.com/you/dockyard.git",  # of the list of apps
        "https://github.com/you/dockyard.git",  # of every app in it
    ]
    assert re.findall(r"(?:targetRevision|value): ([^h]\S+)", root) == ["my-idea", "my-idea"]


@pytest.fixture
def clone(tmp_path, monkeypatch) -> Callable[..., str]:
    """Runs git in somebody's clone of their copy of Dockyard. The server is a folder here."""
    server, folder = str(tmp_path / "server.git"), str(tmp_path / "clone")

    def git(*command: str) -> str:
        who = ("-c", "user.name=You", "-c", "user.email=you@example.com")
        done = subprocess.run(["git", *who, *command], check=True, capture_output=True, text=True)
        return done.stdout.strip()

    git("init", "--quiet", "--bare", "--initial-branch=main", server)
    git("clone", "--quiet", server, folder)
    git("-C", folder, "commit", "--quiet", "--allow-empty", "--message=Hello")
    git("-C", folder, "push", "--quiet", "origin", "HEAD:main")
    monkeypatch.setattr(cluster, "ROOT", Path(folder))
    return lambda *command: git("-C", folder, *command)


def test_the_cluster_follows_your_branch_once_it_is_pushed(clone):
    server = clone("remote", "get-url", "origin")
    assert cluster.followed() == (server, "main")
    clone("switch", "--quiet", "--create", "my-idea")
    assert cluster.followed() == (server, "main")  # only this computer knows the branch
    clone("push", "--quiet", "origin", "my-idea")
    assert cluster.followed() == (server, "my-idea")
    # GitHub tests a pull request on a single commit, which is on no branch.
    clone("checkout", "--quiet", "--detach")
    assert cluster.followed() == (server, clone("rev-parse", "HEAD"))


def test_a_repository_that_does_not_answer_is_not_followed(clone):
    clone("remote", "set-url", "origin", clone("remote", "get-url", "origin") + "-gone")
    assert cluster.followed() is None


def test_a_downloaded_folder_follows_the_original(clone):
    clone("remote", "remove", "origin")
    assert cluster.followed() == cluster.ORIGINAL


@pytest.mark.parametrize(
    "address",
    [
        "https://github.com/you/dockyard.git",
        "git@github.com:you/dockyard.git",
        "ssh://git@github.com/you/dockyard.git",
    ],
)
def test_the_cluster_reads_the_repository_without_a_key(address: str):
    assert cluster.without_key(address) == "https://github.com/you/dockyard.git"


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


@pytest.fixture
def node(monkeypatch):
    """A node without images. "breaks" says how often the copying breaks off."""
    there: set[str] = set()
    tries = []

    def node(breaks: int) -> tuple[list, set]:
        def pour(images: list[str], _: str) -> bool:
            tries.append(images)
            if len(tries) <= breaks:
                return False
            there.update(map(cluster.full_name, images))
            return True

        monkeypatch.setattr(cluster, "pour", pour)
        return tries, there

    monkeypatch.setattr(cluster, "wait_for_node", lambda _: None)
    monkeypatch.setattr(cluster, "images_in", lambda _: there)
    monkeypatch.setattr(cluster, "read", lambda *ask, **_: "sha256:1" if "inspect" in ask else "{}")
    return node


def test_a_node_that_restarts_in_the_middle_gets_its_images_again(node):
    tries, there = node(breaks=2)
    assert cluster.copy_images(["postgres:18"], "server") is True
    assert tries == [["postgres:18"]] * 3
    assert there == {"docker.io/library/postgres:18"}


def test_a_node_that_never_takes_the_images_ends_the_script(node, monkeypatch):
    node(breaks=99)
    # Even if an older image with this name is there: it must not pass for the new one.
    monkeypatch.setattr(cluster, "images_in", lambda _: {"docker.io/library/postgres:18"})
    with pytest.raises(SystemExit, match="does not take the images"):
        cluster.copy_images(["postgres:18"], "server")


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
