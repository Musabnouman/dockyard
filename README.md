# Dockyard

[![tests](https://github.com/Musabnouman/dockyard/actions/workflows/tests.yml/badge.svg?branch=main)](https://github.com/Musabnouman/dockyard/actions/workflows/tests.yml)

A self-hosted internal developer platform on Kubernetes. Every release is checked before it runs and watched after it runs.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/overview-night.webp">
  <img src="docs/images/overview-day.webp" alt="The overview: a very large 1 and the words thing needs you, below them the headline Payments has no maintainer. Behind them stands a yard with one container per team, and on the container of Payments shines an amber lamp">
</picture>

> **Status:** early development. What works today: one command starts Dockyard in a Kubernetes cluster on your computer. People sign in with their company account, see which team needs somebody, manage people and roles, and read who changed what. The cluster does what git says, and every hour it makes a backup and tests it. The sections below describe the full design; the roadmap table shows what actually works. You can help build the rest: [here is how](CONTRIBUTING.md).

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
| 2 | Control plane: sign-in, teams, roles | done |
| 3 | Build and deploy to staging, with rollback | planned |
| 4 | Team isolation | planned |
| 5 | Release passport enforced at admission | planned |
| 6 | Logs, metrics and alerts in the UI | planned |
| 7 | Canary releases and the canary judge | planned |
| 8 | Preview environments per pull request | planned |
| 9 | Model stamp: signed and scanned ML models | planned |
| 10 | Backups, disaster-recovery drill, sample helpdesk app with an ML model, end-to-end demo | planned |

## What you need

| | Always: Docker and uv | To run it in Kubernetes: k3d, kubectl and Helm | To work on it: Node.js and Chrome |
|---|---|---|---|
| Windows | `winget install Docker.DockerDesktop astral-sh.uv` | `winget install k3d.k3d Kubernetes.kubectl Helm.Helm` | `winget install OpenJS.NodeJS.LTS Google.Chrome` |
| macOS | `brew install uv`<br>`brew install --cask docker-desktop` | `brew install k3d kubectl helm` | `brew install node`<br>`brew install --cask google-chrome` |
| Linux | [Docker Engine](https://docs.docker.com/engine/install/), [uv](https://docs.astral.sh/uv/getting-started/installation/) | [k3d](https://k3d.io/#installation), [kubectl](https://kubernetes.io/docs/tasks/tools/install-kubectl-linux/), [Helm](https://helm.sh/docs/intro/install/) | [Node.js](https://nodejs.org/en/download), [Chrome](https://www.google.com/chrome/) |

Then open a new terminal, and on Windows and macOS start Docker Desktop. The oldest versions that are tested: Docker 28, k3d 5.9, Helm 3.22 and Node.js 22.22. uv brings the right Python by itself.

## Run it

With about 3 GB of free memory, this starts Dockyard in a small Kubernetes cluster on your computer. The first time it downloads about 1 GB.

```
git clone https://github.com/Musabnouman/dockyard.git
cd dockyard
uv run scripts/cluster.py up
```

Then open http://dockyard.localhost:8080 and sign in as `carol@example.com` with the password `dockyard-demo`. Carol is the platform admin; `alice`, `bob` and `dave` see less. Everything stays on your computer: the cluster only listens on 127.0.0.1.

| `uv run scripts/cluster.py ...` | What it does |
|---|---|
| `up` | Creates the cluster, or brings it up to date. Safe to run again |
| `backup` | Makes a backup now |
| `restore` | Shows the backups and puts the one you choose back |
| `password` | Shows the password for Argo CD, http://argocd.localhost:8080 (user `admin`) |
| `down` | Makes a last backup, then deletes the cluster |

`k3d cluster stop dockyard` frees the memory, `k3d cluster start dockyard` continues where you left off.

It is used on Windows 10 with Docker Desktop, and for every change GitHub builds the whole cluster on Ubuntu 24.04. Nobody has told us yet how it goes on a Mac. [Would you?](https://github.com/Musabnouman/dockyard/issues/new/choose)

### What "up" does

1. It downloads every image by its digest, the fingerprint of its content. A tag such as `18.7` can be moved to something else later, a digest cannot.
2. It builds Dockyard from this folder: one image with the API and the pages.
3. It creates a cluster with two nodes ([k3d](https://k3d.io): Kubernetes inside Docker) and copies the images into them, so that it also starts without internet.
4. It makes the passwords, once. They exist only in the cluster and in `~/.dockyard`, never in git.
5. It installs [Argo CD](https://argo-cd.readthedocs.io) and points it at [`gitops/`](gitops). From then on Argo CD keeps the cluster equal to the `main` branch of this repository: a push changes the cluster, and a change made by hand is undone. In a copy of your own (a fork), the cluster follows your copy and the branch you are on.

### Your data

The database is the only thing in Dockyard that cannot be built again, so it gets the most care.

- **The data outlives the program.** The database runs in a pod, its files are in a volume. If the pod dies, the next one continues with the same files.
- **A backup is not a backup until it has been restored.** Every hour a job copies the database into a file, loads that file into a second, empty PostgreSQL, copies that one too, and compares the two copies letter by letter. If anything differs, the file is thrown away and the job fails.
- **Backups are outside the cluster**, in `~/.dockyard/backups`. Deleting the cluster does not touch them. The last 48 are kept, and one per day for the 30 days before.
- **Restoring never destroys anything.** The backup is loaded next to the database in use and brought up to date, then the two change names. The old one stays until you delete it.
- **Every program has its own database login.** The API can change rows, but it cannot drop a table or rewrite the log of changes. The backup job can read and nothing else.
- **Nobody else can reach it.** Network policies close every connection that is not on a short list ([`network.yaml`](gitops/workloads/dockyard/network.yaml)).

Tried on a laptop from 2016 (4 cores, 16 GB, busy with other work), with four visitors who ask without a break:

| What we did | What happened |
|---|---|
| Deleted the database's pod | Back after 4 seconds. 4 of 2,313 requests failed, no data was lost |
| Changed the code and ran `up`, twice | Each time the new version was running after 80 seconds. 0 of 9,603 requests failed |
| Deleted the whole cluster | 7 minutes later there was a new one, and the last backup was in it |

What this does not do: a backup every hour means that up to one hour of changes can be lost, and a backup on the same computer does not help when its disk breaks. Copy the folder somewhere else, too.

## Develop Dockyard

[CONTRIBUTING.md](CONTRIBUTING.md) leads you to your first change, step by step. The short version:

```
uv run scripts/dev.py
```

This starts PostgreSQL, a sign-in provider, the API and the web UI, with demo teams and people, and opens http://127.0.0.1:8000 in your browser. The script prints the demo accounts. When you save a file, the page updates itself. Dockyard runs as long as the script does; Ctrl+C stops both.

| Option | What it does |
|---|---|
| `--built` | Like production: the API serves the finished pages |
| `--fresh` | Deletes all local data, also teams you made yourself, and starts with the demo company again |
| `--services` | Only the database and the sign-in provider, for the API tests |

`uv run scripts/check.py` runs all the tests: the style of the code, the API and the backups with a real PostgreSQL, the pages in a real browser, and everything together the way a person uses it. GitHub runs the same command for every pull request.

### The API

`api/` holds the control plane: Python 3.12, FastAPI, SQLAlchemy, Alembic, PostgreSQL 18. The database is built by the same migrations in tests and in production, and the tests treat every warning as an error.

Dependencies are listed in `pyproject.toml` and pinned, with hashes, in `requirements.txt` and `requirements-dev.txt`. After changing `pyproject.toml`, write both again, in `api/`:

```
uv pip compile pyproject.toml --universal --generate-hashes --python-version 3.12 -o requirements.txt
uv pip compile pyproject.toml --universal --generate-hashes --python-version 3.12 --extra dev -o requirements-dev.txt
```

After changing an endpoint, run `uv run scripts/check.py style --fix`. The pages get their types from the API this way, and a test fails if the two disagree.

### The web UI

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/team-night.webp">
  <img src="docs/images/team-day.webp" alt="A team's page: a very large 5 and the word people, below them the name Mobile. Next to it stands the team's container, lit by a floodlight, and in front of it a form to add someone and a list of what happened here">
</picture>

`web/` holds the pages: React and TypeScript. Every page begins with the one number that matters there. Every team is a container in a yard drawn with three.js, which fills the window behind everything else. A crane sets down the container of a new team, and a click on one opens its team. [`web/DESIGN.md`](web/DESIGN.md) has the rules for the look, the words and what may move, and tests hold the pages to them.

- **Every word can be read.** The panels are glass, so what lies behind a word changes while one scrolls. A test takes pictures of the finished pages and measures the contrast of every word in them: at night and by day, on a desktop and on a phone, with a graphics chip and without.
- **The yard is never the only way.** Everything in it is also on the page as text and links. Without a graphics chip there is a still picture, with reduced motion nothing moves, with reduced transparency the glass is solid, and Windows' contrast themes work.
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
