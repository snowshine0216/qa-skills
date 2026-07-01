# MASTER-SPEC — fix-tracker

- **Mode:** spec (single feature; Goal / Non-goals / architecture / testing requirements)
- **Project type:** non-web (Node CLI + cron sweep + thin viewer; testing is pure-unit + fixture-integration + subprocess route-smoke per spec §11 — no browser QA)
- **Source spec:** [`docs/superpowers/specs/2026-07-01-fix-tracker-design.md`](../superpowers/specs/2026-07-01-fix-tracker-design.md) (copied verbatim to `items/001-spec.md`)
- **Feature branch:** `feat/fix-tracker-design` (holds the committed design, CONTEXT.md glossary, ADR 0011)
- **Final PR base:** `main`

## Scope classification

| # | Item | Scope | Rationale |
|---|------|-------|-----------|
| 001 | Build the `fix-tracker` skill: pure core (`model`, `discovery`, `topology`) + effect adapters (`github`, `jenkins`, `jira`) + `resolve`/`registry`/`sweep` + `server`/`static/dashboard.html` + `cli` + committed `config/topology.json` + tests + `SKILL.md`/README/`.env.example`/launchd plist | **IN** | Single cohesive feature. The spec is one design doc for one skill with an ordered build sequence (§12). N=1. |

No OUT items — this is a single-feature spec. `SKIPPED.md` is empty.

## Grounded facts the implementer must NOT re-derive (spec §2)

- Versions read from git `package.json` (source of truth), never the npm registry / Nexus.
- Manifest paths: object-browser & report-editor `production/package.json`; web-dossier `production/src/react/package.json`.
- Versions are opaque strings — **equality-match only**, never parse or order.
- Jira bot `svc-corp-jira-reader` covers mstr-modules PRs only; web-dossier hop is a `svc-corp-jenkins` auto-commit found by version-match.
- Terminal = two jobs on `mstr_internal` Jenkins: war (`web-dossier-.-<release>-.-stage-1-dev`, FreeStyle, war → Nexus, version from `APPLICATION_VERSION`) + image (`container-web-dossier-.-<release>-.-stage-1-docker`).
- Builds batch many merges → build number ≠ fix; correlate by merge-commit-in-changeSet.

## Environment already in place

- `.env` has `JENKINS_MSTR_INTERNAL_{URL,USER,TOKEN}` (auth verified).
- Root `CONTEXT.md` has the *fix-tracker* glossary section; `docs/adr/0011-fix-tracker-terminal-versions-from-build-env-not-artifacts.md` exists.
- `skills/jenkins/scripts/jenkins.mjs --ci mstr_internal`, `skills/jira-cli`, `skills/github` are the reusable adapters to wrap.
