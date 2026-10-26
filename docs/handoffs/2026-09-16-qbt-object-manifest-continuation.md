# Handoff — qa-browser-test object manifest & same-run continuation

Historical handoff update: the `codex/cdt-recovery-*` worktree protection below
records the 2026-09-16 handoff state only. The associated Customer Defect Trends
recovery tooling has since been retired and removed; QBT still lacks a portable
approved closure gate. See
[`../retirements/customer-defect-trends.md`](../retirements/customer-defect-trends.md).

- Handoff path: `docs/handoffs/2026-09-16-qbt-object-manifest-continuation.md`
- Machine transition state: `handoff-committed`
- Human handoff Status: `closed`
- Updated: `2026-09-17T03:05:39Z`

## Goal

Fix the two operator-reported failures of `/qa-browser-test` seen on BCIN-9446: (1) no
human-reviewable test-object manifest exists before the browser run, so inventory reuse is decided
silently and the first run had to be invalidated; (2) continuing a run for a second scenario family
(Save / Save As) forces a new run dir, shared mutable fixtures contaminate lanes, and the reports
are unreadable. Authoritative plan:
`docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md` (APPROVED by operator 2026-09-16,
F7 secret-guard descoped). Five stages; **Stages 1–5 are closed. The plan is complete.**

## Stage status

- Plan/revision: `docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md@1b79bfde35472c97127a110b6db722e1b41e5f158ef5ce52604fe6cdd4ba9e72`
- Closed packet: `docs/plans/qbt-object-manifest-continuation/s5-work-items.json@0392ff317ca0856149a174557d873447e046d0925abef9591fca21a626bfe3f0` (revision 4)
- Readiness review: `docs/plans/qbt-object-manifest-continuation/s5-readiness-review.md@640d3c8f2b0bf24d8b00d9f5e8477fda0c2554ced6a1662c6deff3acce631562`
- Just closed: **Stage 5 — Readable, object-resolving reports**
- Work-item IDs: `S5.1, S5.2, S5.3`
- Requirement IDs: `R1, R2, R3, R4, R5, R6`
- Root session ID: `none` (`operator-attested`)
- Session identity assurance: `operator-attested`
- Transition receipt path: `docs/handoffs/receipts/qbt-object-manifest-continuation-s5.json`
- Integration branch: `fix/qbt-object-manifest-continuation` (head `83aa7e75d`; contains merge `83aa7e75d` of PR #885)
- Kept worktree: `/Users/xuyin/.codex/worktrees/qbt-object-manifest/qa-skills`
- Next stage: `not-applicable` (Stage 5 is the last stage)
- Next milestone (verbatim): `not-applicable`
- Protected foreign work at handoff time: `codex/cdt-recovery-*` worktrees, `fix/qbt-9446-followups` (09-11 plan), `output/qa-browser-test/BCIN-9446/**` historical evidence — read-only. This records historical protection and does not assert those worktrees remain active. Untracked `docs/handoffs/evidence/qbt-object-manifest/s1/stage-done-a-rows.txt` pre-exists; leave it alone.

## Branch + PR

- Branch: `fix/qbt-object-manifest-continuation-s5` (merged)
- PR/ref: https://github.com/xuyin_mstr/qa-skills/pull/885 (MERGED into `fix/qbt-object-manifest-continuation`, never `main`)

## Evidence receipts

| Evidence | Artifact path | SHA-256 | Producing command/review | Result | Acceptance ref |
|---|---|---|---|---|---|
| S5.1 runner | `/Users/xuyin/Documents/Repository/qa-skills/output/qbt-object-manifest-continuation/s5/s5.1-runner.txt` | `258a87d6b25bc1a6d5b4e65a7289d33ecf79355778670548e69070d9e6c6de0a` | S5.1 packet `runnerCommand` this turn | 10 files / 221 tests, exit 0 | `user-message:confirm and /stage-done` |
| S5.2 runner | `/Users/xuyin/Documents/Repository/qa-skills/output/qbt-object-manifest-continuation/s5/s5.2-runner.txt` | `77c5173b1abf715dfc498c9c472ac171e7ec36a9db0f113f67b58d293f666973` | S5.2 packet `runnerCommand` this turn | 10 files / 196 tests, exit 0 | `user-message:confirm and /stage-done` |
| S5.3 runner | `/Users/xuyin/Documents/Repository/qa-skills/output/qbt-object-manifest-continuation/s5/s5.3-runner.txt` | `22677c54e343d15f654d06c13abf13eca5c20edbe782a4c255fd5c3f83c2f55a` | S5.3 packet `runnerCommand` + `bash -n` + `generate-codex-agents.mjs --check` this turn | 11 files / 80 tests, exit 0; `bash -n` ok; `--check` exit 0 | `user-message:confirm and /stage-done` |
| S5.3 umbrella | `docs/handoffs/evidence/qbt-object-manifest/s5/vitest-stage5.txt` | `ebcc0d4a5d8f1326e3d612b3b034459ded294cb60596b26f4d71dda462d3821c` | S5.3 `verification.commands[3]` this turn | 449 files / 6379 tests pass; 6 files / 8 tests pre-existing failures (see Deviations) | `user-message:confirm and /stage-done` |
| E1 final report slice | `docs/handoffs/evidence/qbt-object-manifest/s5/final_report_scenarios.md` | `9fdfa88f0cf69dd8ae170134c97774274e6d5bb2a01da2d09e9e1677e733440a` | `QBT_S5_EVIDENCE_DIR=… npx vitest run …/finalReportScopeRows.test.mjs` this turn | 373 lines (< 400); 70 `### scenario-` headings (35+35); one `## Excluded by scope`; 86 family bullets = 127 units; zero `EXECUTION_SCOPE_EXCLUDED` | `user-message:confirm and /stage-done` |
| E2 test objects table | `docs/handoffs/evidence/qbt-object-manifest/s5/test-objects-table.md` | `481b502b746884063b8e62c093b808bf67db5dca4cee84f74a70fd95bc850b5b` | `QBT_S5_EVIDENCE_DIR=… npx vitest run …/testObjectsTable.test.mjs` this turn | operator columns; inventory-reused rows resolved; clone oid-substituted live link | `user-message:confirm and /stage-done` |
| E2 sidecar uses | `docs/handoffs/evidence/qbt-object-manifest/s5/reverification_uses.json` | `a0be7bf1fe7eb536f69461ea9bc5b8e5008111e3a85ba9217f9eb5d7355c6e35` | same | bindings-first `uses[]` with `open_url` | `user-message:confirm and /stage-done` |
| E-campaign | `docs/handoffs/evidence/qbt-object-manifest/s5/campaign_report.md` | `603213460b75825ed75800a1ea2564d418e4edce4d48b623f73a7f3051a3ebdc` | `QBT_S5_EVIDENCE_DIR=… npx vitest run …/campaignReport.test.mjs` this turn | 2 active runs + 1 segment → 3 family rows; invalidated + legacy listed apart | `user-message:confirm and /stage-done` |
| Evidence tree | `docs/handoffs/evidence/qbt-object-manifest/s5/` | `d6e34e4590e9579a9142e58c47e1e8db1f1c25c85856994978e150a535420e19` | sorted path+file SHA-256 | bound through gate/checkpoint/receipt | `user-message:confirm and /stage-done` |
| Packet readiness (S5 rev 4) | `docs/plans/qbt-object-manifest-continuation/s5-work-items.json` | `0392ff317ca0856149a174557d873447e046d0925abef9591fca21a626bfe3f0` | `node ~/.agents/skills/implementation-plan/scripts/check-readiness.mjs docs/plans/qbt-object-manifest-continuation/s5-work-items.json --root .` | `ready: true`, `issues: []`, `reviewItems: []` | `user-message:confirm and /stage-done` |
| Pre-merge checkpoint | `/Users/xuyin/Documents/Repository/qa-skills/output/qbt-object-manifest-continuation/s5/pre-merge-checkpoint.json` | `67a88327a1eb5d3555cd298c57f06c8e01e2f4d5c8f238feeb9629f966ee6dbe` | write + hash + readback this turn | external; not staged | `user-message:confirm and /stage-done` |

## Merge receipt

| Source branch | Target branch | PR/ref | Merge SHA | Verified by |
|---|---|---|---|---|
| `fix/qbt-object-manifest-continuation-s1` | `fix/qbt-object-manifest-continuation` | https://github.com/xuyin_mstr/qa-skills/pull/877 | `1de8eeaa821f271488ce2d63cbc20cac5c32e91d` | `gh pr view 877` MERGED (Stage 1) |
| `fix/qbt-object-manifest-continuation-s2` | `fix/qbt-object-manifest-continuation` | https://github.com/xuyin_mstr/qa-skills/pull/879 | `6a7e3b61f3124eaefcaea16c2e352edde95b5f50` | `git merge-base --is-ancestor` on integration |
| `fix/qbt-object-manifest-continuation-s3` | `fix/qbt-object-manifest-continuation` | https://github.com/xuyin_mstr/qa-skills/pull/882 | `18e36514a442658ff9105e25670548df36dc6d18` | `git merge-base --is-ancestor 18e36514a fcc301bfb` → ancestor |
| `fix/qbt-object-manifest-continuation-s4` | `fix/qbt-object-manifest-continuation` | https://github.com/xuyin_mstr/qa-skills/pull/883 | `6a3cc3fb8beab97f9984ac1d0b62f232e2af2b93` | `git rev-parse HEAD` on integration after ff-pull equals merge SHA |
| `fix/qbt-object-manifest-continuation-s5` | `fix/qbt-object-manifest-continuation` | https://github.com/xuyin_mstr/qa-skills/pull/885 | `83aa7e75df2ff26e73955a5b0ae96e9bacc561ce` | `git rev-parse HEAD` on integration after ff-pull equals merge SHA |

## Environment & ports

- Node ≥ 22.13 via nvm (host has v25.8.1); vitest 4.1.10.
- `createStrategyTestRepoFixture` `cp -Rpc` still fails on this host in the whole-skill suite (accepted in Stage 1).
- qbt size ratchet is enforcing: `test-support/tests/qbtRatchetGate.test.mjs` vs `test-support/qbt-ratchet/baseline.json`.

## Done (with evidence)

- [x] Stage 1 S1.1–S1.5 merged — PR #877, merge `1de8eeaa8`
- [x] Stage 2 S2.1–S2.5 merged — PR #879, merge `6a7e3b61f`
- [x] Stage 3 S3.1–S3.4 merged — PR #882, merge `18e36514a`
- [x] Stage 4 S4.1–S4.2 merged — PR #883, merge `6a3cc3fb8`
- [x] Stage 5 S5.1–S5.3 merged — PR #885, merge `83aa7e75d`
- [x] Operator `confirm` of OD-S5-2 (sidecar keeps `open_url` live) and OD-S5-3 (campaign hooks + verb) — packet rev 4, checker `ready: true`, `issues: []`
- [x] A-rows this turn all named runnerCommands exit 0 (S5.1 10/221; S5.2 10/196; S5.3 11/80; `bash -n` ok; `--check` exit 0)
- [x] E1/E2/E-campaign evidence captured under `docs/handoffs/evidence/qbt-object-manifest/s5/`
- [x] Pre-merge checkpoint hashed and read back under the primary checkout output root

## Decisions

Approved by operator 2026-09-16 (`confirm`, Stage 3): OD-1 defer, OD-5 fresh strategy-test run per
segment, OD-2 null `finalized_at` while a continuation is live; OD-3 / OD-4 adopted.

Stage 4 — **confirmed 2026-09-16** (user: "confirm and implement"):

- **OD-S4-3** — positive binding evidence only for `renamed_run_dir`.
- **OD-S4-6** — `invalidate <runDir> --check` read-only pre-flight at both bash sites.

Stage 5 — **confirmed 2026-09-17** (user: "confirm and /stage-done"):

- **OD-S5-2** — Open URL from env inventory (oid substitution for clones); sidecar does **not**
  redact `open_url` (`preserveOpenUrls`); both reports show the live lab-host link.
- **OD-S5-3** — best-effort campaign regeneration at `final_report` completion and after
  `--invalidate`, plus `campaign-report <featureRoot>` / `run.sh --campaign-report <KEY>`.
- Non-material, adopted: OD-S5-1, OD-S5-4, OD-S5-5.

## Awaiting human confirmation

- none

## Remaining (ordered)

1. [ ] Follow-up (outside the closed plan, pre-existing since S4 `a88e29ddf`): relocate the
   `silentFailureInventory` accepted entry `run-context/showStatus.mjs:EMPTY_OR_COMMENT_ONLY` →
   `showStatusInvalidation.mjs` in its own PR. Optional: open an integration-to-`main` PR for later
   review; this skill never merges it.

## Deviations

- **S5.1** `familyKeyCompare` test named for the contract's actual behaviour (`localeCompare({ numeric: true })` sorts `campaign_*` before `scenario-*`); the packet's `expectedTests` name said "campaign keys after scenario keys" — contract definition wins.
- **S5.2** `sourceOf` treats the legacy boolean `created: true` as `status: 'created'` (`objectPendingSelection.mjs` back-compat). `legacyUses` duplicates `resolveUses` inside `testObjectsTable.mjs` to avoid a `reproReportBuilder` cycle.
- **S5.3** `run.sh --campaign-report` dispatch sits immediately BEFORE the `--invalidate` block (packet said after it and before `load_node_runtime`; source has `load_node_runtime` before arg parsing).
- Umbrella this turn: 449 files / 6379 tests passed; 6 files / 8 tests fail, all pre-existing and outside S5 (2 × `silentFailureInventory` S4 drift; 6 × `cp -Rpc` strategy-test repo-fixture copies, accepted since Stage 1). Named A-rows all exit 0. Recapture changed `vitest-stage5.txt` (6378 → 6379 passing tests) committed as `72b6a445b` before the gate.

## Transition repair

- none

## Gotchas & landmines

- Integration target remains `fix/qbt-object-manifest-continuation`, never `main`.
- Untracked `docs/handoffs/evidence/qbt-object-manifest/s1/stage-done-a-rows.txt` — leave it alone.
- `preserveOpenUrls` must touch only `open_url` fields; `env.url` and observations stay redacted (OD-S5-2).
- `formatVerificationEvidence` must receive the `rendered` list (S5 CI-1).
- `collectReportEnrichment` is fail-OPEN on the objects facade; `readReportContext` (repro) stays fail-closed (S5 CI-3).
- `--campaign-report <KEY>` uses `feature_dir`, never `latest_run_dir`.

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/qbt-object-manifest/qa-skills && git switch fix/qbt-object-manifest-continuation && git log -1 --oneline
```

## Fresh-session prompt (paste verbatim)

> The plan `docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md` is complete: Stages 1–5
> are closed. Stage 5 merged as PR #885 (`83aa7e75df2ff26e73955a5b0ae96e9bacc561ce`) into
> `fix/qbt-object-manifest-continuation`. Read
> `docs/handoffs/2026-09-16-qbt-object-manifest-continuation.md` first. Worktree
> `/Users/xuyin/.codex/worktrees/qbt-object-manifest/qa-skills`. Remaining optional work: (1) relocate
> the `silentFailureInventory` accepted entry from `showStatus.mjs` to `showStatusInvalidation.mjs`;
> (2) open an integration-to-`main` PR for later review if requested — never merge `main` from a
> stage-done session. Do not touch other worktrees or `output/qa-browser-test/BCIN-9446/**`.
