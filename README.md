# Dockyard

A self-hosted internal developer platform on Kubernetes. Every release is checked before it runs and watched after it runs.

> **Status:** early development, Phase 0 (setup). The sections below describe the design. The roadmap table shows what actually works today.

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
| 0 | Setup: tools, local cluster, registry access | in progress |
| 1 | GitOps base: a change in git changes the cluster | planned |
| 2 | Control plane: sign-in, teams, roles | planned |
| 3 | Build and deploy to staging, with rollback | planned |
| 4 | Team isolation | planned |
| 5 | Release passport enforced at admission | planned |
| 6 | Logs, metrics and alerts in the UI | planned |
| 7 | Canary releases and the canary judge | planned |
| 8 | Preview environments per pull request | planned |
| 9 | Model stamp: signed and scanned ML models | planned |
| 10 | Backups, disaster-recovery drill, sample helpdesk app with an ML model, end-to-end demo | planned |

## Not in scope for v1

Multiple companies and billing, multiple clusters, autoscaling, service mesh, custom domains and TLS, highly available tenant databases, buildpacks, pager integrations.

## A note on isolation

Namespaces, quotas, network policies and RBAC separate teams inside one company. They are not a security boundary against hostile tenants, and Dockyard does not claim to be one.
