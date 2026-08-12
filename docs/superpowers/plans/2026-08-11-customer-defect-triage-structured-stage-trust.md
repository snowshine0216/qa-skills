# Plan: Structured Stage-Trust Completion

## Context

Task 2.6 is on `codex/customer-defect-triage-s2`. Exact-OID review of structured implementation `77cb050dc9f69a8c123300748b055b5ce47c39a5` required stronger Git, filesystem, E2, Stage 4, Stage 6, and Stage 7 trust checks. The correction also proved that raw Playwright JSON cannot authenticate the documented Stage 6 screenshot hashes or accessibility counts. The user approved a separate hash-bound Stage 6 capture/accessibility manifest on 2026-08-11. `origin/main` is 2,747 files divergent and deletes this feature, so this branch selectively incorporates the relevant layout policy instead of rebasing.

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Stage-trust domain | Move leaves to mirrored `scripts/lib/stageTrust/` and `scripts/test/stageTrust/`; keep `scripts/stage-trust.mjs` as the literal launcher | Keep the flat `scripts/lib` and `scripts/test` files | High: the flat surface already forces packed validators and conflicts with repository policy |
| Protected surface | Twenty-six paths: launcher, fourteen production leaves, and eleven mirrored test/helper files | Recompress the rejected twenty-path tree | Medium: path/blob contracts, docs, fixtures, and the successor commit must be rebuilt together |
| Full skill destination | Follow `docs/design/customer-defect-triage/structured-layout.md`; freeze sealed Stage 1 paths now and migrate the remaining flat domains through a later rooted transition | Treat `stageTrust/` as the only structured exception | High: moving sealed predecessors during Task 2.6 invalidates the current trust root |
| Artifact storage | Preserve sealed Stage 1 paths; apply structured run/campaign storage to new mutable and immutable evidence | Relocate existing sealed gates now | Very high: every sealed hash and consumer would need a separately approved migration |
| Stage 6 browser evidence | A5 protects raw `results.json` plus `capture-accessibility-manifest.json`; the manifest transitively hashes the exact eleven captures and machine-readable accessibility report | Trust raw Playwright status or self-authored zero counts alone | High: Stage 7 entry otherwise cannot authenticate the visual/accessibility claim |
| Main integration | Selectively backport layout policy; do not rebase this dirty feature branch onto current `origin/main` | Rebase before continuing | Very high: current main deletes the complete feature and produces a broad unrelated conflict set |

## Assumptions & open questions

- “Like QPO” means domain-grouped production/tests plus separated mutable-run and immutable-campaign storage.
- The user's 2026-08-12 approval authorizes the exact 26-path Task 2.6 surface and records the full mirrored-domain destination for later migration.
- The user's 2026-08-11 follow-up approval authorizes the two-artifact Stage 6 A5 contract and its documentation changes.
- Open questions: none.

## Out of scope

- Moving the original Stage 1 promotion-bound modules before the successor trust root is sealed.
- Relocating or rewriting existing canonical Stage 1 artifacts.
- Rebasing the feature branch onto the divergent current main.
- Running successor review, human approval, or any gate seal before fresh exact-OID reviews approve.

## Steps

1. Add topology REDs for the exact structured 26-path successor surface and forbidden old flat trust paths.
2. Keep the existing trust leaves under `scripts/lib/stageTrust/`; extract `authority.mjs`, `stage4.mjs`, `stage6.mjs`, and `stage7.mjs`; update the launcher/import graph.
3. Keep the mirrored tests under `scripts/test/stageTrust/`; extract `authority.test.mjs` and `rolloutFixtures.mjs`, preserving every adversarial case.
4. Update the trust contract, synthetic Git fixtures, design, plan, and handoff to bind the exact new paths.
5. Bind Stage 6 A5 to raw Playwright JSON and the separate manifest that hashes the exact captures and accessibility report.
6. Run focused, compatibility, size, syntax, readability, import-cycle, and Stage 1 promotion gates.
7. Rebuild the docs and implementation commits, then obtain independent Standards and Spec approvals against the exact implementation OID.
8. Only after both approvals, capture and verify the canonical transition; stop for separate user approval before review or sealing.

## Verification

### Automated checks (blocking)

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Trust behavior | `npx vitest run skills/customer-defect-triage/scripts/test/stageTrust/trust.test.mjs skills/customer-defect-triage/scripts/test/stageTrust/gateCapsule.test.mjs skills/customer-defect-triage/scripts/test/stageTrust/transition.test.mjs skills/customer-defect-triage/scripts/test/stageTrust/entry.test.mjs skills/customer-defect-triage/scripts/test/stageTrust/profiles.test.mjs --reporter=dot` | All files and tests pass |
| A2 | Compatibility | `npx vitest run lib/tests/noBridgeSelector.test.mjs lib/tests/unbounded-exec.test.mjs lib/tests/spawn-timeout-budget.test.mjs --reporter=dot` | 3 files / 10 tests pass |
| A3 | Structural gates | `git diff-tree --no-commit-id --name-only -r HEAD | xargs node test-support/functional-size-gate.mjs` | Every protected module is ≤200 lines and every function ≤50 lines |
| A4 | Stage 1 compatibility | `bash skills/customer-defect-triage/scripts/run.sh require-gate --stage 1 --promotion-seal /Users/xuyin/.qa-skills/output/customer-defect-triage/gates/stage-1/promotion/seal.json` | Prints `Stage 1 gate: green` |
| A5 | Exact topology | `git diff-tree --no-commit-id --name-only -r HEAD` | Exactly the approved 26 protected paths; no old flat trust path remains |

### Eyeball checks (human, evidence pre-captured)

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Structured ownership | Inspect the implementation commit tree and `docs/design/customer-defect-triage/structured-layout.md` | Launcher is thin; production/tests mirror `stageTrust`; authority and Stage 4/6/7 validators have focused owners | Exact commit diff and task report |
