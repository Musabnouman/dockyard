"""Write the API's contract, its OpenAPI description, to api/openapi.json.

Run after changing an endpoint: python -m dockyard_api.contract

The web UI's types are generated from that file. An API change the UI does not know about then
fails a check, instead of failing in someone's browser.
"""

import json
import os
from pathlib import Path

from dockyard_api.main import create_app

CONTRACT_FILE = Path(__file__).resolve().parents[2] / "openapi.json"


def contract() -> str:
    # The app refuses to start without a session key, but describing it signs nothing.
    os.environ.setdefault("DOCKYARD_SESSION_SECRET", "only-for-describing-the-api-0123456789")
    return json.dumps(create_app().openapi(), indent=2) + "\n"


if __name__ == "__main__":
    CONTRACT_FILE.write_text(contract(), encoding="utf-8", newline="\n")
    print(f"wrote {CONTRACT_FILE}")
