# /// script
# requires-python = ">=3.12"
# ///
"""Dockyard in a Kubernetes cluster of its own, on this computer: Windows, macOS or Linux.

    uv run scripts/cluster.py up         create the cluster, or bring it up to date
    uv run scripts/cluster.py backup     make a backup now (the cluster makes one every hour)
    uv run scripts/cluster.py restore    put a backup back; asks which one
    uv run scripts/cluster.py password   the password for Argo CD's own pages
    uv run scripts/cluster.py down       make a last backup, then delete the cluster

Needs Docker, k3d, kubectl and Helm. "up" is safe to run again: it repeats only what is missing.
Backups are in ~/.dockyard/backups. Deleting the cluster does not touch them.
"""

import argparse
import base64
import hashlib
import json
import os
import re
import secrets
import shutil
import socket
import subprocess
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from pathlib import Path

from dev import (
    CLIENT_SECRET_FILE,
    ROOT,
    assert_ready,
    client_secret,
    ignore_clicks,
    politely,
    run,
)

NAME = "dockyard"
HOME = CLIENT_SECRET_FILE.parent  # ~/.dockyard: what belongs to this computer and not into git
BACKUPS = HOME / "backups"
BACKUPS_IN_NODE = "/dockyard-backups"  # gitops/workloads/dockyard/backup.yaml looks there
WORKLOAD = ROOT / "gitops" / "workloads" / "dockyard"
NOTE = "/var/lib/dockyard-images.json"  # in every node: what was copied into it
ORIGINAL = ("https://github.com/Musabnouman/dockyard.git", "main")  # as in gitops/root.yaml

# Every image, pinned by digest. A tag such as "v2.46.1" can be moved to other content later. A
# digest is the fingerprint of the content itself, so it cannot. Docker downloads each one once.
NODE_IMAGES = {  # k3d builds the cluster itself from these
    "rancher/k3s:v1.35.5-k3s1": "2074403abe1bded11ef3dde09d457e13be8e0b64c218b1c4f8269b4565cfbc65",
    "ghcr.io/k3d-io/k3d-proxy:5.9.0": (
        "7be40abfeb6ac9a81d0d4157a7cbf3aacc68a64a1780ca2efb160f1aea915177"
    ),
    "ghcr.io/k3d-io/k3d-tools:5.9.0": (
        "c57abce697e66feeb826922718738fe186b47779312d49d4e51e6fb9b8a6f34d"
    ),
}
POD_IMAGES = {  # copied into every node, so that the cluster also starts without internet
    "rancher/mirrored-pause:3.6": (
        "74c4244427b7312c5b901fe0f67cbc53683d06f4f24c6faee65d4182bf0fa893"
    ),
    "rancher/mirrored-coredns-coredns:1.14.3": (
        "b21d26b915e10acb5bc78715c1e8b6047ab2675389b2bcc18b3a6499d90e74c0"
    ),
    "rancher/mirrored-library-traefik:3.6.13": (
        "34d5089d0b414945342848518b383f11f5b3a645504ed87b77ffeb9d683d0e48"
    ),
    "rancher/klipper-helm:v0.10.0-build20260513": (
        "aa6dc50066508ce3940f511c318b810046c4f336c5c5edd3469c2f146a13731b"
    ),
    "rancher/klipper-lb:v0.4.17": (
        "910944bb0bd94f060a82a56ca1ea1c577d3e49b3473a093a47a985f32e92d94a"
    ),
    "rancher/local-path-provisioner:v0.0.36": (
        "1eba82e9c386038b4af6d69cca7519fac738c28c42735ed48ce70c882ad0d80f"
    ),
    "rancher/mirrored-library-busybox:1.37.0": (
        "101b4afd76732482eff9b95cae5f94bcf295e521fbec4e01b69c5421f3f3f3e5"
    ),
    "quay.io/argoproj/argocd:v3.6.6": (
        "f9e5538c04b2939ba54b4b880af4eeefd5cd8a87b4c64c8eb7bafb2e7fa057dc"
    ),
    "redis:8.6.4-alpine": "2cc044fc5a07c9b701f8f1255a309ae9ad7856e694ac03513bf3648c01e40763",
    "ghcr.io/stefanprodan/podinfo:7.0.0": (
        "c65807f0db417acb213e4e982c1be730f93a58f34a06ff5115c81b0fc0fa8ddf"
    ),
    "dexidp/dex:v2.46.1": "65b72ca0f4b0bf6d4ada84ec21da8851782563404ac7b8f926923d27ceced9ab",
    "postgres:18.7-alpine": "5a7b763f3942d5a6fb42d1d966db8b86de69dfb6ebe7a95670231bc110622a9d",
}
ARGO_CHARTS = "https://argoproj.github.io/argo-helm"
ARGO_CHART = "argo-cd-10.20.12.tgz"  # Argo CD v3.6.6
ARGO_CHART_SHA256 = "f97db3ace770f5e137a21fe0faaa4b5b849276991c4062c1e88ace8b6c147d22"

WELCOME = """
Dockyard runs in its cluster: http://dockyard.localhost:8080

  Sign in as alice, bob, carol (the platform admin) or dave @example.com, password dockyard-demo.
  Argo CD, which keeps the cluster equal to git: http://argocd.localhost:8080
  (user admin; "uv run scripts/cluster.py password" shows the password)

  Free the memory:  k3d cluster stop dockyard      and on again:  k3d cluster start dockyard
  Look inside:      kubectl --context k3d-dockyard -n dockyard get pods
"""


def step(text: str) -> None:
    print(f"==> {text}", flush=True)


def read(*command: str | Path, **options) -> str:
    """Run a command and return what it prints."""
    done = subprocess.run(
        [str(part) for part in command],
        check=False,
        capture_output=True,
        encoding="utf-8",
        **options,
    )
    if done.returncode != 0:
        sys.exit(f"{' '.join(map(str, command[:6]))} ... failed:\n{done.stderr.strip()}")
    return done.stdout


# Always with the name of our cluster. Without it, kubectl would talk to whichever cluster was
# used last on this computer, and that may be another project's.
KUBECTL = ("kubectl", "--context", f"k3d-{NAME}")


def exists(*what: str) -> bool:
    return read(*KUBECTL, "get", *what, "--ignore-not-found", "--output=name").strip() != ""


def put(thing: dict) -> None:
    """Create this object in the cluster, or change it to be like this."""
    apply = ("apply", "--server-side", "--force-conflicts", "--filename=-")
    read(*KUBECTL, *apply, input=json.dumps(thing))


def secret(namespace: str, name: str) -> dict[str, str]:
    """What is in this secret; nothing if it does not exist."""
    where = ("secret", name, "--namespace", namespace)
    found = read(*KUBECTL, "get", *where, "--ignore-not-found", "--output=json")
    values = json.loads(found)["data"] if found else {}
    return {key: base64.b64decode(value).decode() for key, value in values.items()}


def put_secret(namespace: str, name: str, **values: str) -> None:
    put({"apiVersion": "v1", "kind": "Namespace", "metadata": {"name": namespace}})
    keys = {key.replace("_", "-"): value for key, value in values.items()}
    about = {"name": name, "namespace": namespace}
    put({"apiVersion": "v1", "kind": "Secret", "metadata": about, "stringData": keys})


def fetch_images(images: dict[str, str]) -> None:
    for name, digest in images.items():
        pinned = f"{name.rsplit(':', 1)[0]}@sha256:{digest}"
        known = subprocess.run(
            ["docker", "image", "inspect", pinned], check=False, capture_output=True
        )
        if known.returncode != 0:
            run("docker", "pull", "--quiet", pinned)
        run("docker", "tag", pinned, name)


def full_name(image: str) -> str:
    """The name inside the cluster: "postgres:18" is short for "docker.io/library/postgres:18"."""
    host, slash, _ = image.partition("/")
    if slash and ("." in host or ":" in host):
        return image
    return f"docker.io/{image}" if slash else f"docker.io/library/{image}"


def images_in(node: str) -> set[str]:
    lines = read("docker", "exec", node, "ctr", "-n", "k8s.io", "images", "list", "-q")
    return set(lines.split())


def pour(images: list[str], node: str) -> bool:
    """From Docker straight into the node. False if it broke off."""
    platform = read("docker", "version", "--format={{.Server.Os}}/{{.Server.Arch}}").strip()
    save = subprocess.Popen(
        ["docker", "save", f"--platform={platform}", *images], stdout=subprocess.PIPE
    )
    load = ["docker", "exec", "-i", node, "ctr", "-n", "k8s.io", "images", "import", "-"]
    done = subprocess.run(load, stdin=save.stdout, stdout=subprocess.DEVNULL, check=False)
    save.stdout.close()
    save.wait()
    return done.returncode == 0


def wait_for_node(node: str, seconds: int = 120) -> None:
    """Until its store of images answers, and Kubernetes too."""

    def answers(*command: str) -> bool:
        return subprocess.run(command, check=False, capture_output=True).returncode == 0

    end = time.monotonic() + seconds
    while not (
        answers("docker", "exec", node, "ctr", "-n", "k8s.io", "version")
        and answers(*KUBECTL, "get", "--raw=/readyz")
    ):
        if time.monotonic() > end:
            sys.exit(f"{node} does not come back. What it says: docker logs --tail 50 {node}")
        time.sleep(1)


def copy_images(images: list[str], node: str) -> bool:
    """Copy what the node lacks from Docker into the node. True if there was anything to copy."""
    # An image gets another fingerprint on its way, because only the variant for this processor is
    # copied. So the node keeps a note with the fingerprints that Docker had for its images.
    copied = json.loads(read("docker", "exec", node, "sh", "-c", f"cat {NOTE} || echo {{}}"))
    fingerprints = read("docker", "image", "inspect", "--format={{.Id}}", *images).split()
    wanted = dict(zip(images, fingerprints, strict=True))
    there = images_in(node)
    lacking = [
        image
        for image in images
        if copied.get(image) != wanted[image] or full_name(image) not in there
    ]
    if not lacking:
        return False
    print(f"    {node}: {', '.join(lacking)}", flush=True)
    for _ in range(3):
        if pour(lacking, node):
            break
        # Rarely, a node restarts just now. It comes back by itself, but the copying does not.
        print(f"    {node} broke off. Once more, as soon as it answers.", flush=True)
        wait_for_node(node)
    else:
        sys.exit(f"{node} does not take the images. What it says: docker logs --tail 50 {node}")
    # Trust the result, not the exit code.
    if missing := {full_name(image) for image in lacking} - images_in(node):
        sys.exit(f"{node} still lacks {', '.join(sorted(missing))}")
    note = json.dumps(copied | wanted)
    read("docker", "exec", "-i", node, "sh", "-c", f"cat > {NOTE}", input=note)
    return True


def give_memory_back(node: str) -> None:
    """Docker Desktop runs in a virtual machine, which keeps in memory every file it has read: now
    several GB of images. Windows and macOS would miss that memory. It holds only copies."""
    if "Desktop" in read("docker", "info", "--format={{.OperatingSystem}}"):
        read("docker", "exec", node, "sh", "-c", "sync; echo 1 > /proc/sys/vm/drop_caches")


def cluster_state() -> str:
    """ "missing", "stopped" or "running"."""
    for cluster in json.loads(read("k3d", "cluster", "list", "--output=json")):
        if cluster["name"] == NAME:
            nodes = cluster["nodes"]
            return "running" if all(node["State"]["Running"] for node in nodes) else "stopped"
    return "missing"


def start_cluster() -> bool:
    """True if the cluster is a new one."""
    state = cluster_state()
    if state != "running":
        with socket.socket() as probe:
            probe.settimeout(1)
            if probe.connect_ex(("127.0.0.1", 8080)) == 0:
                sys.exit(
                    "Port 8080 is in use. If scripts/dev.py is running, stop it with Ctrl+C.\n"
                    "If it is not, free the port with: docker stop dockyard-dev-sign-in-1"
                )
    if state == "missing":
        BACKUPS.mkdir(parents=True, exist_ok=True)
        BACKUPS.chmod(0o777)  # written by the backup job, which runs as another user
        run(
            *("k3d", "cluster", "create", "--config", ROOT / "infra" / "k3d" / "cluster.yaml"),
            *("--volume", f"{BACKUPS}:{BACKUPS_IN_NODE}@server:*;agent:*"),
        )
        return True
    if state == "stopped":
        run("k3d", "cluster", "start", NAME)
    if BACKUPS_IN_NODE not in read("docker", "inspect", f"k3d-{NAME}-server-0"):
        sys.exit(
            "This cluster is from before Dockyard made backups and has no folder for them.\n"
            "Delete it and run this again: uv run scripts/cluster.py down --no-backup"
        )
    return False


def install_argo_cd() -> None:
    chart = HOME / ARGO_CHART
    if not chart.exists():
        name, version = re.fullmatch(r"(.+)-([\d.]+)\.tgz", ARGO_CHART).groups()
        run("helm", "pull", name, "--repo", ARGO_CHARTS, "--version", version, "-d", HOME)
    if hashlib.sha256(chart.read_bytes()).hexdigest() != ARGO_CHART_SHA256:
        sys.exit(f"{chart} is not the file that Dockyard was tested with. Delete it and try again.")
    read(
        *("helm", "--kube-context", f"k3d-{NAME}", "upgrade", "--install", "argocd", chart),
        *("--namespace", "argocd", "--create-namespace", "--wait", "--timeout", "10m"),
        *("--values", ROOT / "platform" / "argocd" / "values.yaml"),
    )


def git(*command: str) -> subprocess.CompletedProcess[str]:
    """Ask git, without the logins that this computer knows: Argo CD in the cluster has none."""
    env = {**os.environ, "GIT_TERMINAL_PROMPT": "0", "GIT_ASKPASS": "", "SSH_ASKPASS": ""}
    ask = ["git", "-C", str(ROOT), "-c", "credential.helper=", *command]
    return subprocess.run(ask, check=False, capture_output=True, text=True, env=env)


def without_key(address: str) -> str:
    """git@github.com:you/dockyard.git needs a key, https://github.com/you/dockyard.git does not."""
    return re.sub(r"^(?:ssh://)?git@([^:/]+)[:/]", r"https://\1/", address)


def followed() -> tuple[str, str] | None:
    """The repository and the branch that the cluster shall be like: those of this folder.

    None if nobody can say at the moment, for example without internet.
    """
    if not shutil.which("git") or not (origin := git("remote", "get-url", "origin").stdout.strip()):
        return ORIGINAL  # downloaded, not cloned
    address = without_key(origin)
    branch = git("symbolic-ref", "--short", "--quiet", "HEAD").stdout.strip()
    if not branch:  # one commit instead of a branch: this is how GitHub tests a pull request
        return address, git("rev-parse", "HEAD").stdout.strip()
    answer = git("ls-remote", "--exit-code", address, f"refs/heads/{branch}").returncode
    if answer == 2:  # it answers, but nobody has pushed this branch yet
        return address, "main"
    return (address, branch) if answer == 0 else None


def root_application(address: str, revision: str) -> str:
    """gitops/root.yaml for this repository instead of the original one."""
    root = (ROOT / "gitops" / "root.yaml").read_text(encoding="utf-8")
    branch = re.compile(rf"(targetRevision|value): {ORIGINAL[1]}$", re.MULTILINE)
    return branch.sub(rf"\1: {revision}", root.replace(ORIGINAL[0], address))


def follow_git() -> None:
    """Tell Argo CD which repository to follow."""
    source = followed()
    if source is None:
        if exists("application", "root", "--namespace=argocd"):
            print("    cannot reach the repository, so the cluster follows the same one as before")
            return
        print("    the repository of this folder is private or out of reach")
        source = ORIGINAL
    read(*KUBECTL, "apply", "--filename=-", input=root_application(*source))
    print(f"    it follows {source[0]} ({source[1]})")


def put_secrets() -> bool:
    """True if a program that is already running knows an old one."""
    # Made once. The database stores its passwords in its volume when it starts for the first
    # time, so new ones here would only lock Dockyard out.
    if not exists("secret", "database", "--namespace", NAME):
        who = ("postgres", "owner", "api", "backup")
        put_secret(NAME, "database", **{name: secrets.token_hex(24) for name in who})
    # Dockyard and the sign-in provider have to agree on this one. It is a new one if somebody
    # has deleted ~/.dockyard. A new session secret would sign everybody out, so that one stays.
    shared, known = client_secret(), secret(NAME, NAME)
    session = known.get("session-secret") or secrets.token_hex(32)
    put_secret("dex", "dex-client", client_secret=shared)
    put_secret(NAME, NAME, oidc_client_secret=shared, session_secret=session)
    return known.get("oidc-client-secret", shared) != shared


def restart(namespace: str, name: str) -> None:
    if exists("deployment", name, "--namespace", namespace):  # not yet in a new cluster
        which = ("--namespace", namespace, f"deployment/{name}")
        read(*KUBECTL, "rollout", "restart", *which)
        read(*KUBECTL, "rollout", "status", "--timeout=5m", *which)


def dockyard_answers() -> bool:
    """Ask the way a browser does. Not every system finds *.localhost by itself, so help a bit."""
    request = urllib.request.Request(
        "http://127.0.0.1:8080/readyz", headers={"Host": "dockyard.localhost:8080"}
    )
    try:
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        return opener.open(request, timeout=5).status == 200
    except OSError:
        return False


def not_ready() -> str:
    """The pods that are still on their way, for somebody who is waiting."""
    pods = json.loads(read(*KUBECTL, "get", "pods", "--all-namespaces", "--output=json"))["items"]
    waiting = [
        pod["metadata"]["name"]
        for pod in pods
        if pod["status"]["phase"] in ("Pending", "Running")
        and not all(c["ready"] for c in pod["status"].get("containerStatuses", [{"ready": False}]))
    ]
    return ", ".join(waiting) or "Argo CD to read the repository"


def wait_for_dockyard(minutes: int = 10) -> None:
    deadline, said = time.monotonic() + minutes * 60, ""
    while not dockyard_answers():
        if time.monotonic() > deadline:
            sys.exit(
                f"Dockyard did not start within {minutes} minutes. What the cluster says:\n"
                + read(*KUBECTL, "get", "applications", "--namespace=argocd")
                + read(*KUBECTL, "get", "pods", "--all-namespaces")
            )
        if (now := not_ready()) != said:
            print(f"    waiting for {now}", flush=True)
            said = now
        time.sleep(3)


def up(_: argparse.Namespace) -> None:
    step("Downloading what is missing")
    fetch_images(NODE_IMAGES | POD_IMAGES)
    step("Building Dockyard from this folder")
    version = re.search(r"newTag: (\S+)", (WORKLOAD / "kustomization.yaml").read_text())[1]
    image = f"{NAME}:{version}"
    # Without a birth certificate (provenance): it contains the time, so every build would look new.
    run("docker", "build", "--quiet", "--provenance=false", "--tag", image, ROOT)
    step("Starting the cluster")
    new = start_cluster()
    step("Copying images into it")
    with ThreadPoolExecutor() as both:  # the two nodes at the same time
        nodes = [f"k3d-{NAME}-server-0", f"k3d-{NAME}-agent-0"]
        list(both.map(lambda node: copy_images(list(POD_IMAGES), node), nodes))
        changed = list(both.map(lambda node: copy_images([image], node), nodes))
    give_memory_back(nodes[0])
    step("Argo CD: from now on the cluster does what git says")
    install_argo_cd()
    new_secret = put_secrets()
    follow_git()
    # Kubernetes sees no reason to restart them: the image has the same name as before, and a
    # program only reads its secrets when it starts.
    if new_secret:
        restart("dex", "dex")
    if any(changed) or new_secret:
        restart(NAME, NAME)
    step("Waiting for Dockyard")
    wait_for_dockyard()
    print(WELCOME)
    if new and (count := len(backups())):
        print("This is a new Dockyard, with only the demo company in it. Backups from before:")
        print(f"{count}. To put one back: uv run scripts/cluster.py restore\n")


def run_job(recipe: str, **settings: str) -> bool:
    """Start a job from gitops/workloads/dockyard/backup.yaml now and show what it says."""
    here = (*KUBECTL, "--namespace", NAME)
    job = f"{recipe}-by-hand-{datetime.now():%H%M%S}"
    recipe = ("create", "job", job, f"--from=cronjob/{recipe}")
    plan = json.loads(read(*here, *recipe, "--dry-run=client", "--output=json"))
    del plan["metadata"]["ownerReferences"]  # the schedule did not start it and must not count it
    plan["spec"] |= {"backoffLimit": 0, "ttlSecondsAfterFinished": 24 * 60 * 60}
    pod = plan["spec"]["template"]["spec"]
    for container in [*pod.get("initContainers", []), *pod["containers"]]:
        more = [{"name": name, "value": value} for name, value in settings.items()]
        container["env"] = [*container.get("env", []), *more]
    read(*here, "create", "--filename=-", input=json.dumps(plan))
    while True:
        status = json.loads(read(*here, "get", "job", job, "--output=json"))["status"]
        ends = {end["type"] for end in status.get("conditions", []) if end["status"] == "True"}
        if ends & {"Complete", "Failed"}:
            break
        time.sleep(1)
    for container in [*pod.get("initContainers", []), *pod["containers"]]:  # in this order
        said = [*here, "logs", f"job/{job}", "--container", container["name"]]
        subprocess.run(said, check=False, stderr=subprocess.DEVNULL)  # never started: nothing
    return "Complete" in ends


def backup(_: argparse.Namespace) -> None:
    if not run_job("backup"):
        sys.exit("There is no new backup. The reason is above.")
    print(f"The folder: {BACKUPS}")


def backups() -> list[re.Match]:
    """Every backup in the folder, the newest first."""
    pattern = re.compile(
        r"dockyard-(\d{4}-\d\d-\d\dT\d\d-\d\d-\d\dZ)-(\d+)-teams-(\d+)-people\.sql\.gz"
    )
    names = [path.name for path in BACKUPS.glob("dockyard-*")] if BACKUPS.exists() else []
    return [match for name in sorted(names, reverse=True) if (match := pattern.fullmatch(name))]


def restore(options: argparse.Namespace) -> None:
    found = backups()
    if not found:
        sys.exit(f"There are no backups in {BACKUPS}")
    chosen = options.name
    if chosen is None:
        print("Which backup? The newest is at the bottom.\n")
        for number, match in reversed(list(enumerate(found, start=1))):
            made = datetime.strptime(match[1], "%Y-%m-%dT%H-%M-%SZ").replace(tzinfo=UTC)
            when = f"{made.astimezone():%a %d %b %Y, %H:%M}"
            print(f"  {number:3}   {when}   {match[2]:>3} teams, {match[3]:>3} people")
        answer = input("\nIts number (or just Enter to leave everything as it is): ").strip()
        if not answer:
            return
        if not answer.isdecimal() or not 1 <= int(answer) <= len(found):
            sys.exit(f"{answer} is not in the list.")
        chosen = found[int(answer) - 1][0]
    if not run_job("restore", BACKUP=chosen):
        sys.exit("Nothing was replaced. The reason is above.")
    wait_for_dockyard(minutes=2)


def password(_: argparse.Namespace) -> None:
    secret = ("get", "secret", "argocd-initial-admin-secret", "--namespace=argocd")
    print(read(*KUBECTL, *secret, "--output=go-template={{.data.password | base64decode}}"))


def down(options: argparse.Namespace) -> None:
    state = cluster_state()
    if state == "missing":
        sys.exit("There is no cluster.")
    if not options.no_backup:
        step("One last backup")
        possible = state == "running" and exists("cronjob", "backup", "--namespace", NAME)
        if not possible or not run_job("backup"):
            sys.exit(
                "There is no new backup, so nothing was deleted. Start the cluster with 'up' first,\n"
                "or delete it without a backup: uv run scripts/cluster.py down --no-backup"
            )
    run("k3d", "cluster", "delete", NAME)
    print(f"The cluster is gone. The backups are still in {BACKUPS}")


def main() -> None:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    commands = parser.add_subparsers(required=True, metavar="up|backup|restore|password|down")
    for command in (up, backup, restore, password, down):
        commands.add_parser(command.__name__).set_defaults(command=command)
    commands.choices["restore"].add_argument("name", nargs="?", help="a file in the folder")
    commands.choices["down"].add_argument("--no-backup", action="store_true")
    options = parser.parse_args()
    assert_ready("docker", "k3d", "kubectl", "helm")
    ignore_clicks()
    options.command(options)


if __name__ == "__main__":
    politely(main)
