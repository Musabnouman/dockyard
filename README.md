# Dockyard

A self-hosted internal developer platform on Kubernetes. Every release is checked before it runs and watched after it runs.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/overview-night.webp">
  <img src="docs/images/overview-day.webp" alt="The overview: a yard with one container per team, the headline Payments has no maintainer, a chart of the changes in the last eight weeks and the latest activity">
</picture>

> **Status:** early development. What works today: a local cluster that deploys whatever git says, and a web UI where people sign in with their company account, see which team needs somebody, manage people and roles, and read who changed what. The sections below describe the full design; the roadmap table shows what actually works.

## The problem

A company with 50 to 200 engineers in several teams shares one set of servers. Each team wants to ship often without breaking production, without affecting other teams, and with a record an auditor can check. Dockyard gives them one path from pull request to production.

## How a change moves through Dockyard

1. **Preview.** Opening a pull request creates a temporary copy of the app with its own URL. Closing the pull request deletes it.
2. **Verify.** CI builds the image, records every package inside it (SBOM), scans it for known vulnerabilities and signs the results. The cluster refuses images that fail these checks, including images deployed by hand.
3. **Watch.** Production receives the new version gradually. Dockyard compares its error rate and latency with the current version, then either completes the rollout or rolls back and opens an incident record.

Every night, Dockyard also checks the SBOM of every running release against newly published vulnerabilities.

## Release passport

Each release collects signed stamps (attestations) on its image digest.

| Stamp | Meaning | Required for |
|---|---|---|
| Built | CI provenance: which commit and workflow produced the image | preview, staging, production |
| Scanned | SBOM and vulnerability result; expires after 7 days, or earlier when a new critical CVE matches | preview, staging, production |
| Tested | Smoke tests passed on staging | production |
| Approved | A team maintainer approved the release | production |
| Model | For services that ship ML models: each model file is signed, scanned for code that would run when it is loaded, and listed in an ML-BOM | every environment, for services that ship models |

Stamps can be revoked. When a new critical CVE matches a release, a model is found to be malicious, or a signing key is compromised, Dockyard records the revocation, flags every affected release, and the cluster refuses new deployments of them.

Every gate is a deterministic check that anyone can re-run and explain. Statistics appear in one place only: rollouts to production are judged by a sequential statistical test that bounds how often a healthy release is rolled back, because "is the new version worse, or is this noise?" is a genuinely uncertain question.

## Planned architecture

- **Control plane:** FastAPI and PostgreSQL (API, worker, canary judge); React and TypeScript UI.
- **Build:** a reusable GitHub Actions workflow (BuildKit, Trivy, cosign) that pushes to GitHub Container Registry.
- **Delivery:** Argo CD (GitOps) and Argo Rollouts on k3s (k3d for local development).
- **Policy:** Kyverno admission policies that verify signatures and attestations.
- **Observability:** Prometheus, Loki with Grafana Alloy, Alertmanager and Grafana.

## Roadmap

| Phase | Goal | Status |
|---|---|---|
| 0 | Setup: tools, local cluster, registry access | done |
| 1 | GitOps base: a change in git changes the cluster | done |
| 2 | Control plane: sign-in, teams, roles | in progress: API, database, sign-in, permissions and web UI done; next, Dockyard runs in its own cluster, with backups |
| 3 | Build and deploy to staging, with rollback | planned |
| 4 | Team isolation | planned |
| 5 | Release passport enforced at admission | planned |
| 6 | Logs, metrics and alerts in the UI | planned |
| 7 | Canary releases and the canary judge | planned |
| 8 | Preview environments per pull request | planned |
| 9 | Model stamp: signed and scanned ML models | planned |
| 10 | Backups, disaster-recovery drill, sample helpdesk app with an ML model, end-to-end demo | planned |

## Run it locally

Tested on Windows 10 with Docker Desktop (WSL2 backend, 10 GB memory limit for WSL).

Requirements: Docker Desktop, k3d 5.9, Helm 4, kubectl, the GitHub CLI (`gh`, logged in with admin rights on the repository for the one-time deploy key) and OpenSSH (`ssh-keygen`).

```powershell
powershell -ExecutionPolicy Bypass -File scripts\dev-up.ps1
```

The script is safe to re-run. It:

1. pulls every image by its pinned digest, once; later runs reuse Docker's cache;
2. creates the cluster from `infra/k3d/cluster.yaml`;
3. copies the application images into every node, so the cluster never downloads them;
4. installs Argo CD with `platform/argocd/values.yaml`;
5. on the first run, creates a read-only deploy key for this repository and gives Argo CD the private half (stored outside the repository);
6. applies `gitops/root.yaml`. From then on, Argo CD deploys whatever is in `gitops/` on `main`.

Then open:

- the hello app: http://hello.localhost:8080
- Argo CD: http://argocd.localhost:8080 (user `admin`, password from `scripts\argocd-password.ps1`)

Pause the cluster to free memory with `k3d cluster stop dockyard` and resume it with `k3d cluster start dockyard`. Delete it with `scripts\dev-down.ps1`.

Measured on this setup: a change pushed to `gitops/` reached the running app in 71 seconds with no manual command, and a manual change made in the cluster was reverted by Argo CD in about 2 seconds.

## Develop Dockyard

You need Docker, [uv](https://docs.astral.sh/uv/), Node.js 22.12 or newer, and Google Chrome for the tests. The cluster above is only needed for work on deployments.

```powershell
uv run scripts/dev.py
```

This starts PostgreSQL, a sign-in provider, the API and the web UI, with demo teams and people, and opens http://127.0.0.1:8000 in your browser. The script prints the demo accounts. When you save a file, the page updates itself. Dockyard runs as long as the script does; Ctrl+C stops both.

| Option | What it does |
|---|---|
| `--built` | Like production: the API serves the finished pages |
| `--fresh` | Deletes all local data, also teams you made yourself, and starts with the demo company again |
| `--services` | Only the database and the sign-in provider, for the API tests |

So far this is tested on Windows only. The script is written for macOS and Linux as well; reports are welcome.

### Tests

| What | Command |
|---|---|
| The API, against a real PostgreSQL | `uv run scripts/dev.py --services`, then in `api/`: `.\.venv\Scripts\python.exe -m pytest` |
| The pages in a real browser, with a pretend API | in `web/`: `npm test` |
| Everything together, the way a person uses it: real sign-in, real database | in `web/`: `npm run e2e` |
| Style and types | in `web/`: `npm run check`; in `api/`: `.\.venv\Scripts\python.exe -m ruff check ..` |

### The API

`api/` holds the control plane: Python 3.12, FastAPI, SQLAlchemy, Alembic, PostgreSQL 18. The database is built by the same migrations in tests and in production, and the tests treat every warning as an error.

Dependencies are listed in `pyproject.toml` and pinned, with hashes, in `requirements.txt` and `requirements-dev.txt`. After changing `pyproject.toml`, regenerate both:

```powershell
uv pip compile pyproject.toml --universal --generate-hashes --python-version 3.12 -o requirements.txt
uv pip compile pyproject.toml --universal --generate-hashes --python-version 3.12 --extra dev -o requirements-dev.txt
```

After changing an endpoint, run `python -m dockyard_api.contract` and then `npm run types` in `web/`. The UI gets its types from the API this way, and a test fails if the two disagree.

### The web UI

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/team-night.webp">
  <img src="docs/images/team-day.webp" alt="A team's page: its name next to its container, the people in it with their roles, a form to add someone, and what happened here">
</picture>

`web/` holds the pages: React and TypeScript. Every team is a container in a yard drawn with three.js. A crane sets down the container of a new team, and a click on one opens its team. [`web/DESIGN.md`](web/DESIGN.md) explains the look, the words and what may move.

- **The yard is never the only way.** Everything in it is also on the page as text and links. Without a graphics chip there is a still picture, with reduced motion nothing moves, and Windows' contrast themes work.
- **The API serves the pages itself, from the same address.** There is no second server, and no other website may talk to the API.
- **The browser may only run Dockyard's own files.** A strict content security policy forbids scripts, styles and fonts from anywhere else, and pages cannot be embedded in other sites.
- **The pages only hide what you may not do. The API decides it**, on every request.

### Signing in

Sign-in uses OpenID Connect. Locally, the provider is [Dex](https://dexidp.io) with demo people; in a company it would be their own login (GitHub, Google, Azure AD, LDAP) and Dockyard would not change. Only people who were added to a team, or made platform admin, get in.

The browser never holds a token: the API exchanges the one-time code with the provider itself (authorization code flow with PKCE), verifies the ID token, and gives the browser only a signed, HttpOnly session cookie.

### Who can do what

| | Not signed in | Not in the team | Viewer | Developer | Maintainer | Platform admin |
|---|---|---|---|---|---|---|
| See a team and its members | 401 | 404 | yes | yes | yes | yes |
| Add, change or remove members | 401 | 404 | 403 | 403 | yes | yes |
| Create a team | 401 | 403 | 403 | 403 | 403 | yes |

- **404 means "not found", on purpose.** Someone outside a team gets the same answer for a real team as for an invented one, so names cannot be guessed.
- **The check is attached to the router, not to each endpoint.** Everything under `/api/teams/{slug}` passes through `access.py`. A test finds every team endpoint by itself and attacks it as an outsider, so a new one cannot be forgotten.
- **Changes are accepted only from Dockyard's own pages** (`origin.py`). Apps hosted by Dockyard often share its domain, and browsers treat those as the same site, so the cookie setting alone would not stop them.
- **One spelling per email address.** Addresses are stored in lowercase ASCII, enforced by the database.

`api/tests/test_teams.py` holds the same table and runs every cell.

## Not in scope for v1

Multiple companies and billing, multiple clusters, autoscaling, service mesh, custom domains and TLS, highly available tenant databases, buildpacks, pager integrations.

## A note on isolation

Namespaces, quotas, network policies and RBAC separate teams inside one company. They are not a security boundary against hostile tenants, and Dockyard does not claim to be one.

## Licence

[Apache License 2.0](LICENSE): use it, change it and share it, also at work and for money. Keep the licence and the [NOTICE](NOTICE) file with it, and say what you changed. Work by others inside Dockyard is listed in [`web/public/third-party-notices.md`](web/public/third-party-notices.md).
