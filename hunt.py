"""Temporary: create the cluster, copy the images, delete it, again and again."""

import subprocess
import sys

sys.path.insert(0, "scripts")
import cluster


class Enough(Exception):
    """The images are in the nodes."""


def enough() -> None:
    raise Enough


cluster.install_argo_cd = enough  # the step after the copying
for turn in range(1, 5):
    try:
        cluster.up(None)
    except Enough:
        print(f"TURN {turn} fine", flush=True)
    except BaseException as error:
        print(f"TURN {turn} FAILED: {error!r}", flush=True)
        sys.exit(1)
    for node in ("server-0", "agent-0"):
        ask = ["docker", "inspect", "--format={{.RestartCount}}", f"k3d-dockyard-{node}"]
        if (count := subprocess.check_output(ask, text=True).strip()) != "0":
            print(f"TURN {turn} RESTARTED: {node} {count} times", flush=True)
            sys.exit(1)
    subprocess.run(["k3d", "cluster", "delete", "dockyard"], check=True, capture_output=True)
