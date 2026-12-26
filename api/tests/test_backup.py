"""Backups, run the way the cluster runs them: the same image, scripts and logins, no rights at all.

Everything happens in throwaway containers, next to the databases of the other tests.
"""

import re
import subprocess
import threading
import uuid
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path

import psycopg
import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from dockyard_api.seed import seed

API_DIR = Path(__file__).resolve().parents[1]
WORKLOAD = API_DIR.parent / "gitops" / "workloads" / "dockyard"
IMAGE = re.search(r"image: (postgres:\S+)", (WORKLOAD / "database.yaml").read_text())[1]
LOCKED = ["--user=70:70", "--read-only", "--cap-drop=ALL", "--security-opt=no-new-privileges"]
LOGINS = {"postgres": "secret-0", "dockyard": "secret-1"}
LOGINS |= {"dockyard_api": "secret-2", "dockyard_backup": "secret-3"}


def docker(*arguments: str | Path) -> subprocess.CompletedProcess[str]:
    command = ["docker", *(str(argument) for argument in arguments)]
    return subprocess.run(command, capture_output=True, text=True, check=False, timeout=120)


def scratch(folder: str) -> str:
    return f"--tmpfs={folder}:uid=70,gid=70"


class Server:
    """The database of the cluster, set up by roles.sql, and the jobs that work on it."""

    def __init__(self, name: str) -> None:
        self.name = name

    def url(self, login: str, database: str = "dockyard", driver: str = "") -> str:
        return f"postgresql{driver}://{login}:{LOGINS[login]}@127.0.0.1:{self.port}/{database}"

    def ask(self, question: str, login: str = "postgres", database: str = "dockyard") -> list:
        with psycopg.connect(self.url(login, database), autocommit=True) as connection:
            cursor = connection.execute(question)
            return cursor.fetchall() if cursor.description else []

    def upgrade(self, version: str = "head", database: str = "dockyard") -> None:
        engine = create_engine(self.url("dockyard", database, "+psycopg"))
        with engine.begin() as connection:
            config = Config(str(API_DIR / "alembic.ini"))
            config.attributes["connection"] = connection
            command.upgrade(config, version)
        engine.dispose()

    def empty(self, version: str = "head") -> None:
        """An empty Dockyard, with the tables of this version."""
        self.start_over()
        self.upgrade(version)

    def start_over(self) -> None:
        """The database exactly as roles.sql left it: no tables at all."""
        self.ask("DROP DATABASE IF EXISTS dockyard WITH (FORCE)", database="postgres")
        self.ask("CREATE DATABASE dockyard OWNER dockyard TEMPLATE untouched", database="postgres")

    def add_demo_company(self) -> None:
        engine = create_engine(self.url("dockyard_api", driver="+psycopg"))  # as the cluster does
        with Session(engine) as db:
            seed(db)
            db.commit()
        engine.dispose()

    def job(self, script: str, login: str, *options: str, folder: Path, **settings: str):
        settings |= {"PGHOST": "db", "PGUSER": login, "PGPASSWORD": LOGINS[login]}
        return docker(
            *("run", "--rm", f"--network={self.name}", *LOCKED, scratch("/tmp")),
            *(f"--volume={WORKLOAD}:/scripts:ro", f"--volume={folder}:/backups"),
            *(f"--env={name}={value}" for name, value in settings.items()),
            *(*options, IMAGE, "sh", "-c", script),
        )

    def backup(self, folder: Path, *options: str):
        script = "sh /scripts/backup.sh"
        return self.job(script, "dockyard_backup", *options, folder=folder, PGDATABASE="dockyard")

    def restore(self, half: str, folder: Path, name: str = ""):
        script = f"sh /scripts/restore.sh {half}"
        return self.job(script, "postgres", folder=folder, BACKUP=name)


@pytest.fixture(scope="module")
def server() -> Iterator[Server]:
    server = Server(f"dockyard-test-{uuid.uuid4().hex[:8]}")
    assert docker("network", "create", server.name).returncode == 0
    try:
        started = docker(
            *("run", "--detach", "--rm", f"--name={server.name}", f"--network={server.name}"),
            *("--network-alias=db", "--publish=127.0.0.1::5432", *LOCKED),
            *map(scratch, ("/var/lib/postgresql", "/var/run/postgresql", "/tmp")),
            f"--volume={WORKLOAD / 'roles.sql'}:/docker-entrypoint-initdb.d/roles.sql:ro",
            f"--env=POSTGRES_PASSWORD={LOGINS['postgres']}",
            f"--env=OWNER_PASSWORD={LOGINS['dockyard']}",
            f"--env=API_PASSWORD={LOGINS['dockyard_api']}",
            f"--env=BACKUP_PASSWORD={LOGINS['dockyard_backup']}",
            IMAGE,
        )
        assert started.returncode == 0, started.stderr
        wait = "until pg_isready -q -h 127.0.0.1; do sleep 0.2; done"
        assert docker("exec", server.name, "timeout", "60", "sh", "-c", wait).returncode == 0
        server.port = docker("port", server.name, "5432").stdout.strip().rsplit(":", 1)[1]
        server.ask("CREATE DATABASE untouched TEMPLATE dockyard", database="postgres")
        yield server
    finally:
        docker("rm", "--force", server.name)
        docker("network", "rm", server.name)


@pytest.fixture
def folder(tmp_path: Path) -> Path:
    tmp_path.chmod(0o777)  # the job runs as somebody else
    return tmp_path


def names(folder: Path) -> list[str]:
    return sorted(path.name for path in folder.iterdir())


def everything(server: Server) -> dict[str, list]:
    tables = ("users", "teams", "memberships", "changes", "alembic_version")
    return {table: sorted(server.ask(f"SELECT t::text FROM {table} t")) for table in tables}


@dataclass(frozen=True)
class Saved:
    folder: Path
    old: list[str]  # what was in the folder before, newest first
    name: str  # the backup of the demo company ...
    content: dict[str, list]  # ... and what it must contain


@pytest.fixture(scope="module")
def saved(server: Server, tmp_path_factory: pytest.TempPathFactory) -> Saved:
    """One real backup of the demo company, in a folder that holds fifty days of older ones."""
    folder = tmp_path_factory.mktemp("backups")
    folder.chmod(0o777)
    now = datetime.now(UTC)
    old = [
        f"dockyard-{now - timedelta(hours=hours):%Y-%m-%dT%H-%M-%SZ}-6-teams-12-people.sql.gz"
        for hours in range(1, 50 * 24)
    ]
    for name in [*old, "notes.txt"]:
        (folder / name).touch()
    server.empty()
    server.add_demo_company()
    content = everything(server)
    done = server.backup(folder)
    assert done.returncode == 0, done.stdout + done.stderr
    [name] = [path.name for path in folder.iterdir() if path.stat().st_size]
    return Saved(folder, old, name, content)


def put_back(server: Server, saved: Saved) -> None:
    for half in ("load", "swap"):
        done = server.restore(half, saved.folder, saved.name)
        assert done.returncode == 0, done.stdout + done.stderr


def test_a_backup_brings_everything_back(server: Server, saved: Saved):
    server.empty()  # the accident
    server.ask("INSERT INTO teams (id, slug, name) VALUES (gen_random_uuid(), 'new', 'New')")
    put_back(server, saved)
    assert everything(server) == saved.content

    # The new database still belongs to the same logins, with the same limits.
    server.ask("UPDATE teams SET name = 'Payments' WHERE slug = 'payments'", "dockyard_api")
    with pytest.raises(psycopg.errors.InsufficientPrivilege):
        server.ask("DROP TABLE changes", "dockyard_api")
    # And the one from before is not lost, in case the restore was the mistake.
    [(old,)] = server.ask("SELECT datname FROM pg_database WHERE datname LIKE 'dockyard_until%'")
    server.ask(f"ALTER DATABASE {old} WITH ALLOW_CONNECTIONS true")
    assert server.ask("SELECT slug FROM teams", database=old) == [("new",)]
    server.ask(f"DROP DATABASE {old}")


def test_which_backups_stay(saved: Saved):
    kept = [name for name in reversed(names(saved.folder)) if name != "notes.txt"]
    assert (saved.folder / "notes.txt").exists()  # not ours, so not ours to delete
    assert kept[:48] == [saved.name, *saved.old[:47]]  # the last 48
    older, days = saved.old[47:], [name[9:19] for name in kept[48:]]
    assert len(days) == 30 and days == sorted(set(days), reverse=True)  # then one per day
    assert kept[48:] == [next(name for name in older if name[9:19] == day) for day in days]


def test_the_name_says_what_is_inside(saved: Saved):
    assert re.fullmatch(r"dockyard-[\d-]{10}T[\d-]{8}Z-6-teams-12-people\.sql\.gz", saved.name)


def test_dockyard_keeps_asking_during_the_swap(server: Server, saved: Saved):
    """The running API reconnects at once. That must not get in the way of the renaming."""
    server.empty()
    stop, answers = threading.Event(), []

    def visitor() -> None:
        while not stop.is_set():
            try:
                answers.append(server.ask("SELECT count(*) FROM teams", "dockyard_api"))
            except psycopg.OperationalError:
                answers.append(None)

    visitors = [threading.Thread(target=visitor) for _ in range(4)]
    for thread in visitors:
        thread.start()
    try:
        put_back(server, saved)
    finally:
        stop.set()
        for thread in visitors:
            thread.join()
    assert answers[0] == [(0,)] and answers[-1] == [(6,)]  # they asked before and after


def test_a_dropped_database_comes_back_too(server: Server, saved: Saved):
    server.ask("DROP DATABASE dockyard WITH (FORCE)", database="postgres")
    put_back(server, saved)
    assert everything(server) == saved.content


def test_a_wrong_name_changes_nothing(server: Server, folder: Path):
    server.empty()
    before = everything(server)
    done = server.restore("load", folder, "dockyard-1999.sql.gz")
    assert done.returncode == 1 and "There is no backup called dockyard-1999.sql.gz" in done.stdout
    assert everything(server) == before


def test_an_older_backup_is_brought_up_to_date(server: Server, folder: Path):
    server.empty("0003")  # before teams had colours
    server.ask(
        "INSERT INTO teams (id, slug, name) VALUES (gen_random_uuid(), 'old-team', 'Old')",
        "dockyard_api",
    )
    assert server.backup(folder).returncode == 0
    server.upgrade()
    assert server.restore("load", folder, names(folder)[0]).returncode == 0
    server.upgrade(database="dockyard_restored")
    assert server.restore("swap", folder).returncode == 0
    assert server.ask("SELECT slug, color FROM teams", "dockyard_api") == [("old-team", 0)]


def test_a_file_that_loses_a_line_is_not_kept(server: Server, folder: Path, tmp_path_factory):
    """A backup that loads without an error and still lacks something is the dangerous kind."""
    server.empty()
    server.add_demo_company()
    tools = tmp_path_factory.mktemp("tools")
    (tools / "psql").write_bytes(
        b"#!/bin/sh\n"
        b'case "$*" in\n'
        b"*single-transaction*)\n"
        b"    awk '/\\tviewer\\t/ && !lost { lost = 1; next } { print }' | /usr/local/bin/psql \"$@\" ;;\n"
        b'*) exec /usr/local/bin/psql "$@" ;;\n'
        b"esac\n"
    )
    for item in (tools, tools / "psql"):
        item.chmod(0o755)  # the job runs as somebody else
    path = "--env=PATH=/tools:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
    done = server.backup(folder, f"--volume={tools}:/tools:ro", path)
    assert done.returncode != 0
    assert "Comparing" in done.stdout and "BACKUP FAILED" in done.stdout, done
    assert names(folder) == []


def test_a_full_disk_leaves_no_half_backup(server: Server, folder: Path):
    server.empty()
    server.add_demo_company()
    script = (
        "head -c 4096 /dev/zero > /full/other\n"  # the disk has room for this and nothing else
        "sed s,^folder=/backups,folder=/full, /scripts/backup.sh > /tmp/backup.sh\n"
        "sh /tmp/backup.sh; echo exit $?; ls -A /full"
    )
    small_disk = "--tmpfs=/full:uid=70,size=4k"
    done = server.job(script, "dockyard_backup", small_disk, folder=folder, PGDATABASE="dockyard")
    assert re.search(r"BACKUP FAILED. No file was kept.\nexit [1-9]\d*\nother\n\Z", done.stdout), (
        done
    )


def test_an_unfinished_dockyard_is_not_worth_a_backup(server: Server, folder: Path):
    """No tables at all: saving that would only push a good backup out."""
    server.start_over()
    assert server.backup(folder).returncode != 0
    assert names(folder) == []


def test_every_login_can_do_only_its_job(server: Server):
    server.empty()
    server.add_demo_company()
    for login, attempt, refusal in [
        ("dockyard_api", "DROP TABLE changes", "must be owner"),
        ("dockyard_api", "ALTER TABLE changes DISABLE TRIGGER ALL", "must be owner"),
        ("dockyard_api", "DROP TRIGGER changes_can_only_grow ON changes", "must be owner"),
        ("dockyard_api", "DELETE FROM changes", "can only grow"),
        ("dockyard_api", "UPDATE changes SET actor_id = team_id", "can only grow"),
        ("dockyard_api", "TRUNCATE changes", "permission denied"),
        ("dockyard_api", "CREATE TABLE mine (x int)", "permission denied"),
        ("dockyard_api", "SET ROLE dockyard", "permission denied"),
        ("dockyard_backup", "DELETE FROM memberships", "permission denied"),
        ("dockyard_backup", "UPDATE teams SET name = 'x'", "permission denied"),
        ("dockyard", "CREATE DATABASE mine", "permission denied"),
    ]:
        with pytest.raises(psycopg.Error, match=refusal):
            server.ask(attempt, login)
