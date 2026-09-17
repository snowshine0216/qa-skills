# Handoff — qa-browser-test object manifest & same-run continuation

- Handoff path: `docs/handoffs/2026-09-16-qbt-object-manifest-continuation.md`
- Machine transition state: `active`
- Human handoff Status: `open`
- Updated: `2026-09-17T02:38:41Z`

## Goal

Fix the two operator-reported failures of `/qa-browser-test` seen on BCIN-9446: (1) no
human-reviewable test-object manifest exists before the browser run, so inventory reuse is decided
silently and the first run had to be invalidated; (2) continuing a run for a second scenario family
(Save / Save As) forces a new run dir, shared mutable fixtures contaminate lanes, and the reports
are unreadable. Authoritative plan:
`docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md` (APPROVED by operator 2026-09-16,
F7 secret-guard descoped). Five stages; **Stages 1–4 are closed. Stage 5 is in planning:
packet rev 4 approved (checker `ready: true`, operator confirmed OD-S5-2 override and OD-S5-3);
implementation in progress.**

## Stage status

- Plan/revision: `docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md@1b79bfde35472c97127a110b6db722e1b41e5f158ef5ce52604fe6cdd4ba9e72` (the `uses` resolution decision row now records OD-S5-2)
- Approved packet: `docs/plans/qbt-object-manifest-continuation/s5-work-items.json@0392ff317ca0856149a174557d873447e046d0925abef9591fca21a626bfe3f0` (revision 4; checker `ready: true`, `issues: []`)
- Readiness review: `docs/plans/qbt-object-manifest-continuation/s5-readiness-review.md@640d3c8f2b0bf24d8b00d9f5e8477fda0c2554ced6a1662c6deff3acce631562`
- Closed packet (Stage 4): `docs/plans/qbt-object-manifest-continuation/s4-work-items.json@3b4af5ebce5416d29d6a724cfaf1cd8e600644d38d47f98c31421b91c7be2647` (revision 3); review `s4-readiness-review.md@e92786ccb2b44c054b36e183f99e7050ac619c0b0c2fc081dd50b1fa8ee500ff`
- Active: **Stage 5 — Readable, object-resolving reports** (implementation authorized 2026-09-17)
- Work-item IDs: `S5.1, S5.2, S5.3`
- Requirement IDs: `R1, R2, R3, R4, R5, R6, R7`
- Root session ID: `none` (`operator-attested`)
- Session identity assurance: `operator-attested`
- Transition receipt path: `docs/handoffs/receipts/qbt-object-manifest-continuation-s4.json` (last closed stage; S5 receipt not yet minted)
- Integration branch: `fix/qbt-object-manifest-continuation` (head `bee06e9a2`; contains merge `6a3cc3fb8` of PR #883)
- Kept worktree: `/Users/xuyin/.codex/worktrees/qbt-object-manifest/qa-skills` (checked out on `fix/qbt-object-manifest-continuation-s5`)
- Next stage: `not-applicable` (Stage 5 is the last stage)
- Stage 5 milestone (verbatim): "For a 44cca384-shaped run the final report renders the 35 selected units in full and the 127 excluded units as a per-family one-line summary; matrix rows carry scenario titles; both reports contain a native "Test objects" table resolved from manifest bindings (inventory-reused and cloned alike); `campaign_report.md` rolls up runs and segments under the key dir."
- Protected foreign work: `codex/cdt-recovery-*` worktrees, `fix/qbt-9446-followups` (09-11 plan), `output/qa-browser-test/BCIN-9446/**` historical evidence — read-only. Untracked `docs/handoffs/evidence/qbt-object-manifest/s1/stage-done-a-rows.txt` pre-exists; leave it alone.

## Branch + PR

- Branch: `fix/qbt-object-manifest-continuation-s5` (created from `fix/qbt-object-manifest-continuation` at `bee06e9a2`; docs-only commits so far)
- PR/ref: https://github.com/xuyin_mstr/qa-skills/pull/885 (OPEN → `fix/qbt-object-manifest-continuation`, never `main`)
- Previous stage: `fix/qbt-object-manifest-continuation-s4` → https://github.com/xuyin_mstr/qa-skills/pull/883 (MERGED)

## Evidence receipts

| Evidence | Artifact path | SHA-256 | Producing command/review | Result | Acceptance ref |
|---|---|---|---|---|---|
| S4.1 runner | `docs/handoffs/evidence/qbt-object-manifest/s4/vitest-stage4.txt` | `daf59ebde87d33301fb917a796ebd6555f753095eb1845e1a6b383caa513d79e` | S4.1 packet `runnerCommand` this turn | 10 files / 126 tests, exit 0; `bash -n skills/qa-browser-test/scripts/run.sh` clean | `user-message:confirm and /stage-done` |
| S4.2 runner | same | same | S4.2 packet `runnerCommand` this turn | 11 files / 51 tests, exit 0 | `user-message:confirm and /stage-done` |
| S4.2 second command | same | same | S4.2 `verification.commands[1]` this turn | 61 files / 760 tests, exit 0 | `user-message:confirm and /stage-done` |
| E1 INVALIDATED.md | `docs/handoffs/evidence/qbt-object-manifest/s4/INVALIDATED.md` | `89af86ff53892662e9a401297432cfcc730f8609af14a4b372e0ed2663ccb69c` | A1 CLI capture (`QBT_S4_EVIDENCE_DIR`) | reason text, sha, do-not-resume sentence | `user-message:confirm and /stage-done` |
| E1 run.json | `docs/handoffs/evidence/qbt-object-manifest/s4/run.json` | `b03e72c4459f3ac6729b6a23249a835701339afb0651f169043861b250e67d17` | same | marker beside unchanged `finalized_at` `2026-09-16T09:00:00.000Z` | `user-message:confirm and /stage-done` |
| A4 show-status | `docs/handoffs/evidence/qbt-object-manifest/s4/show-status.txt` | `13afa50f0ec736643f46433daca370b853415ca1e21361ca1aa5eccf7d651a3d` | same | first-class + `strategy-test` renamed + `invalidated-review-*`; no `legacy-*` row | `user-message:confirm and /stage-done` |
| E2 refusals | `docs/handoffs/evidence/qbt-object-manifest/s4/refusals.txt` | `40c9d0d98bf321e49b525745c5885d60bf40bf820f32391b92e51010c84e09fb` | same | four lines: runStage RUN_REFUSED, `--check` RUN_REFUSED, CONTINUATION_REFUSED (marker), plan_reuse.json skipped_reason | `user-message:confirm and /stage-done` |
| Evidence tree | `docs/handoffs/evidence/qbt-object-manifest/s4/` | `a787a3dbe0375e43d4364f3d3aecdf67717493080e8a1e688435199487a62599` | sorted path+file SHA-256 | bound through gate/checkpoint/receipt | `user-message:confirm and /stage-done` |
| Packet readiness (S4) | `docs/plans/qbt-object-manifest-continuation/s4-work-items.json` | `3b4af5ebce5416d29d6a724cfaf1cd8e600644d38d47f98c31421b91c7be2647` | `node ~/.agents/skills/implementation-plan/scripts/check-readiness.mjs docs/plans/qbt-object-manifest-continuation/s4-work-items.json --root .` | `ready: true`, `issues: []` | `user-message:confirm and /stage-done` |
| Packet readiness (S5 rev 4) | `docs/plans/qbt-object-manifest-continuation/s5-work-items.json` | `0392ff317ca0856149a174557d873447e046d0925abef9591fca21a626bfe3f0` | `node ~/.agents/skills/implementation-plan/scripts/check-readiness.mjs docs/plans/qbt-object-manifest-continuation/s5-work-items.json --root .` | `ready: true`, `issues: []`, `reviewItems: []` | `user-message:confirm OD-S5-3` |
| S5.1 runner + domain | (stdout) | — | `npx vitest run skills/qa-browser-test/scripts/test/run-reporting skills/qa-browser-test/scripts/test/agentRunSummarizerScopeClause.test.mjs test-support/tests/qbtRatchetGate.test.mjs` | 30 files / 425 tests, exit 0; `generate-codex-agents.mjs --check` exit 0 | `user-message:confirm OD-S5-3` |
| S5.2 domain | (stdout) | — | `npx vitest run …/test/run-reporting …/test/pipeline …/agentReportersTestObjectsClause.test.mjs …/agentRunSummarizerScopeClause.test.mjs test-support/tests/qbtRatchetGate.test.mjs` | 62 files / 785 tests, exit 0; `--check` exit 0 | `user-message:confirm OD-S5-3` |
| S5.3 domain + run.sh | (stdout) | — | `bash -n skills/qa-browser-test/scripts/run.sh && npx vitest run …/run-reporting …/pipeline …/run-context …/runShCampaignReport.test.mjs …/runShInvalidate.test.mjs …/runShDryRun.test.mjs test-support/tests/qbtRatchetGate.test.mjs` | 77 files / 960 tests, exit 0 | `user-message:confirm OD-S5-3` |
| E1 final report slice | `docs/handoffs/evidence/qbt-object-manifest/s5/final_report_scenarios.md` | `9fdfa88f0cf69dd8ae170134c97774274e6d5bb2a01da2d09e9e1677e733440a` | `QBT_S5_EVIDENCE_DIR=… npx vitest run …/finalReportScopeRows.test.mjs` | 373 lines (< 400); 35 raw + 35 verification headings; one `## Excluded by scope`; 86 family bullets = 127 units; zero `EXECUTION_SCOPE_EXCLUDED` | pending eyeball |
| E2 test objects table | `docs/handoffs/evidence/qbt-object-manifest/s5/test-objects-table.md` | `481b502b746884063b8e62c093b808bf67db5dca4cee84f74a70fd95bc850b5b` | `QBT_S5_EVIDENCE_DIR=… npx vitest run …/testObjectsTable.test.mjs` | operator's columns (Scenario, Alias, Role, Title, Object id, Folder, Open); inventory-reused rows resolved; clone oid-substituted live link | pending eyeball |
| E2 sidecar uses | `docs/handoffs/evidence/qbt-object-manifest/s5/reverification_uses.json` | `a0be7bf1fe7eb536f69461ea9bc5b8e5008111e3a85ba9217f9eb5d7355c6e35` | same | bindings-first `uses[]` with `open_url` | pending eyeball |
| E-campaign | `docs/handoffs/evidence/qbt-object-manifest/s5/campaign_report.md` | `603213460b75825ed75800a1ea2564d418e4edce4d48b623f73a7f3051a3ebdc` | `QBT_S5_EVIDENCE_DIR=… npx vitest run …/campaignReport.test.mjs` | 2 active runs + 1 segment → 3 family rows with latest status/provenance; invalidated + legacy runs listed apart | pending eyeball |
| Umbrella | `docs/handoffs/evidence/qbt-object-manifest/s5/vitest-stage5.txt` | `9ad5f4bec4f1a3d80890613742819ab02bf1b7eb633caef1832c23cb85b18679` | `npx vitest run skills/qa-browser-test test-support/tests/qbtRatchetGate.test.mjs` | 449 files / 6378 tests pass; 6 files / 8 tests pre-existing failures (see Deviations) | `user-message:confirm OD-S5-3` |
| S5 readiness review | `docs/plans/qbt-object-manifest-continuation/s5-readiness-review.md` | `640d3c8f2b0bf24d8b00d9f5e8477fda0c2554ced6a1662c6deff3acce631562` | cold-implementer + cross-stage subagent reviews, re-verified by orchestrator | 16 CI + 9 XS findings dispositioned in rev 2; OD-S5-2 decided in rev 3; OD-S5-3 confirmed in rev 4 | `user-message:for OD-S5-2 -> the reverification sidecar needn't redact…` |

## Merge receipt

| Source branch | Target branch | PR/ref | Merge SHA | Verified by |
|---|---|---|---|---|
| `fix/qbt-object-manifest-continuation-s1` | `fix/qbt-object-manifest-continuation` | https://github.com/xuyin_mstr/qa-skills/pull/877 | `1de8eeaa821f271488ce2d63cbc20cac5c32e91d` | `gh pr view 877` MERGED (Stage 1) |
| `fix/qbt-object-manifest-continuation-s2` | `fix/qbt-object-manifest-continuation` | https://github.com/xuyin_mstr/qa-skills/pull/879 | `6a7e3b61f3124eaefcaea16c2e352edde95b5f50` | `git merge-base --is-ancestor` on integration |
| `fix/qbt-object-manifest-continuation-s3` | `fix/qbt-object-manifest-continuation` | https://github.com/xuyin_mstr/qa-skills/pull/882 | `18e36514a442658ff9105e25670548df36dc6d18` | `git merge-base --is-ancestor 18e36514a fcc301bfb` → ancestor |
| `fix/qbt-object-manifest-continuation-s4` | `fix/qbt-object-manifest-continuation` | https://github.com/xuyin_mstr/qa-skills/pull/883 | `6a3cc3fb8beab97f9984ac1d0b62f232e2af2b93` | `git rev-parse HEAD` on integration after ff-pull equals merge SHA |
| `fix/qbt-object-manifest-continuation-s5` (not-yet-merged) | `fix/qbt-object-manifest-continuation` | https://github.com/xuyin_mstr/qa-skills/pull/885 | none | pending (`gh pr view 885`) |

## Environment & ports

- Node ≥ 22.13 via nvm (host has v25.8.1); vitest 4.1.10.
- `createStrategyTestRepoFixture` `cp -Rpc` still fails on this host in the whole-skill suite (accepted in Stage 1).
- qbt size ratchet is enforcing: `test-support/tests/qbtRatchetGate.test.mjs` vs `test-support/qbt-ratchet/baseline.json`. After S4: `showStatus.mjs` 405 / `main` 95 (was 412 / 108, still grandfathered); `stageDispatch.main` 50 / 50.

## Done (with evidence)

- [x] Stage 1 S1.1–S1.5 merged — PR #877, merge `1de8eeaa8`
- [x] Stage 2 S2.1–S2.5 merged — PR #879, merge `6a7e3b61f`
- [x] Stage 3 S3.1–S3.4 merged — PR #882, merge `18e36514a`
- [x] Stage 4 S4.1–S4.2 merged — PR #883, merge `6a3cc3fb8`
- [x] Operator `confirm` of OD-S4-3 and OD-S4-6 — packet rev 3, checker `ready: true`, `issues: []`
- [x] A-rows this turn all exit 0 (S4.1 10/126; S4.2 11/51; umbrella 61/760; `bash -n` ok)
- [x] E1/E2 evidence captured under `docs/handoffs/evidence/qbt-object-manifest/s4/`
- [x] Pre-merge checkpoint hashed and read back under the primary checkout output root
- [x] Branch `fix/qbt-object-manifest-continuation-s5` created from integration `bee06e9a2`
- [x] S5 packet rev 1 → rev 2 (all 16 CI + 9 XS findings dispositioned) → rev 3 (OD-S5-2 decided) → rev 4 (OD-S5-3 confirmed) — `Packet readiness (S5 rev 4)` receipt
- [x] S5 readiness review written and refreshed for rev 3 — `S5 readiness review` receipt
- [x] Plan `uses` resolution decision row amended with OD-S5-2 (report-time inventory URL; sidecar keeps `open_url` live)

## Decisions

Approved by operator 2026-09-16 (`confirm`, Stage 3): OD-1 defer, OD-5 fresh strategy-test run per
segment, OD-2 null `finalized_at` while a continuation is live; OD-3 / OD-4 adopted.

Stage 4 — **confirmed 2026-09-16** (user: "confirm and implement"):

- **OD-S4-3** — positive binding evidence only for `renamed_run_dir`.
- **OD-S4-6** — `invalidate <runDir> --check` read-only pre-flight at both bash sites.
- Non-material, adopted: OD-S4-1 stamp `finalized_at` + finalize provenance; OD-S4-2 refuse every stage; OD-S4-4 no lib/run-trace or strategy-test changes; OD-S4-5 different reason → `already_invalidated`.

Stage 5 — **OD-S5-2 decided 2026-09-17** (user: "for OD-S5-2 -> the reverification sidecar needn't
redact, so lab-host URLs render same as the final report -> shows a live link"):

- **OD-S5-2** — Open URL resolved at report time from the env inventory store (oid substitution for
  clones of a base with a URL; `—` when unknown; no project GUID invented). **The reverification
  sidecar does NOT redact `open_url`** — `buildSidecar` returns
  `preserveOpenUrls(redactEvidenceObject(sidecar), sidecar)` (pure helper in `testObjectsTable.mjs`,
  re-attaches only `test_objects[i].open_url` and `scenarios[i].uses[j].open_url`). Both reports
  render the identical live lab-host link; every other sidecar string stays redacted as today
  (`env.url` still `[REDACTED_HOST]`; existing `redacts authToken=...` test stays green).
  Reporter rule: Open = `[open](<url>)` when non-null, `—` only when null.
- Non-material, recommendation adopted unless overridden: OD-S5-1 (family = source scenario;
  excluded block before the Matrix; verification-evidence section filtered to `rendered`), OD-S5-4
  (campaign row = family; latest = newest unit completion with `meta.json` fallback; worst-of-units;
  provenance = admitting segment; `plan differs` flag), OD-S5-5 (operator's six columns + Scenario;
  sidecar `test_objects[]` covers all in-scope units).

- **OD-S5-3 — confirmed 2026-09-17** (user: "confirm OD-S5-3"): recommendation (a) — best-effort
  regeneration at `final_report` completion (in-memory completed `{ task, run }`, XS-1) and after
  `--invalidate`, PLUS on-demand direct verb `campaign-report <featureRoot>` /
  `run.sh --campaign-report <KEY>` (dispatched via `feature_dir`, never `latest_run_dir`;
  `DIRECT_VERB_STAGES` pin twenty-one → twenty-two).

## Awaiting human confirmation

- Eyeball E1 (`final_report_scenarios.md`), E2 (`test-objects-table.md`, `reverification_uses.json`) and E-campaign (`campaign_report.md`) under `docs/handoffs/evidence/qbt-object-manifest/s5/`, review + merge the Stage 5 PR, then `/stage-done`.

## Remaining (ordered)

1. [x] Operator confirmed OD-S5-3 → packet rev 4, `check-readiness.mjs` `ready: true`, `issues: []`; committed (`77b04f797`).
2. [x] S5.1 implemented + committed `9df875739`; S5.2 `25e6c94e5`; S5.3 `cf451289f` (implementer subagents, RED→GREEN per packet, ratchet gate green after each).
3. [x] E1/E2/E-campaign evidence + umbrella `vitest-stage5.txt` captured under `docs/handoffs/evidence/qbt-object-manifest/s5/`.
4. [x] PR https://github.com/xuyin_mstr/qa-skills/pull/885 opened → `fix/qbt-object-manifest-continuation` (never `main`).
5. [ ] Operator eyeball E1/E2/E-campaign, review + merge PR #885; then `/stage-done` (Stage 5 is the last stage).
6. [ ] Follow-up (outside the S5 packet, pre-existing on integration since S4 `a88e29ddf`): `scripts/test/trace/silentFailureInventory.test.mjs` still lists `run-context/showStatus.mjs:EMPTY_OR_COMMENT_ONLY` although the catch moved to `showStatusInvalidation.mjs` — relocate the accepted entry (one-line test change) in its own PR.

## Deviations

- **S5.1** `familyKeyCompare` test named for the contract's actual behaviour (`localeCompare({ numeric: true })` sorts `campaign_*` before `scenario-*`); the packet's `expectedTests` name said "campaign keys after scenario keys" — contract definition wins. The `## Excluded by scope` block additionally asserts it does not contain `scope.expression`.
- **S5.2** `sourceOf` treats the legacy boolean `created: true` as `status: 'created'` (the `objectPendingSelection.mjs` back-compat convention) so legacy aggregates render `created`, not `unresolved`. `legacyUses` duplicates `resolveUses`'s rule inside `testObjectsTable.mjs` instead of importing it (avoids the forbidden `reproReportBuilder` cycle).
- **S5.3** `run.sh --campaign-report` dispatch sits immediately BEFORE the `--invalidate` block (the packet said after it and before `load_node_runtime`, but `load_node_runtime` precedes arg parsing in the source and the `--invalidate` block resolves a run dir); intent preserved — no run is resolved or minted.
- Full-repo `npx vitest run` (quality gate) after S5.3: two S5-caused failures fixed in a follow-up commit — `runShCampaignReport.test.mjs` split so no `it` exceeds the spawn-timeout budget (`SPAWN_MS × MAX_ATTEMPTS`, `lib/tests/spawn-timeout-budget.test.mjs`), and `skills/qa-artifact-map/targets/qa-browser-test/stages.mjs` re-copied verbatim from the SKILL.md Pipeline table (Stage 8 row changed by S5; the Stage 2.7 row drift pre-dated S5). Remaining full-suite failures are pre-existing: `tools/knowledge-dashboard/test/glossaryApi.test.mjs` (untracked `knowledge/_catalog.json` missing on this host), the 6 `cp -Rpc` fixture files, and the 2 `silentFailureInventory` S4 drift cases. NOTE: the full run rewrites tracked `docs/handoffs/evidence/qpo-clarification/**` files — `git checkout -- docs/handoffs/evidence/qpo-clarification` afterwards.
- Umbrella `vitest-stage5.txt`: 449 files / 6378 tests passed; 6 files / 8 tests fail, all pre-existing and outside S5 (2 × `silentFailureInventory` S4 drift above; 6 × `cp -Rpc` strategy-test repo-fixture template copies, deterministic on this host — accepted since Stage 1). S5 domain runs (`run-reporting` + `pipeline` + `run-context` + run.sh static tests + ratchet gate): 77 files / 960 tests, exit 0.

- Packet regex `/invalidated \((marker|…)\)/` does not match the specified continue detail `source run is invalidated and cannot be continued (<source>)`. Tests match `/invalidated and cannot be continued \((marker|task_status|invalidated_md|renamed_run_dir)\)/`.
- `invalidatedRunMessage` lives in `runInvalidation.mjs` and is re-exported from `stageResumeGuards.mjs` (packet named the latter).
- `vitest-stage4.txt` is the vitest summary (61 files / 760 tests) because the second command was piped (non-TTY); file/test counts and exit 0 are present.
- Packet JSON was pretty-printed at rev 3 by `JSON.stringify` (formatting-only churn on unchanged fields).

## Transition repair

- none

## Gotchas & landmines

- PR target remains `fix/qbt-object-manifest-continuation`, never `main`.
- Do not edit `coverage-contract/manifestBuilder.mjs`, `fixtureGroups.mjs`, `manifestFreeze.mjs`, `scheduler.mjs`; `lib/run-trace` is read-only for Stage 4 (`parseRunId` import only).
- `latest_run_dir BCIN-9446` resolves TODAY to the hand-renamed, invalidated `runs/strategy-test` — `--continue BCIN-9446` and `--repro-report BCIN-9446` currently target it; with S4 they must now refuse `source_invalidated` before mutating. Do not run either against the primary checkout while testing.
- `lib/json-io.readJson` THROWS on a parse error (falls back only on ENOENT) — invalidation reads use `readJsonOrFailure`.
- The runStage guard sits BEFORE `preparePostCompletionLifecycle`; `stageDispatch.main` is 50 lines (the ratchet limit).
- `usage()` must keep the sentence matching `/Invalidated\s+runs are ineligible/` (`runShDryRun.test.mjs:38-43`).
- `run.sh` must NOT export `SCENARIO_FILTER` in continue mode (S3 CI-2).
- Migration-minted `legacy-*` dirs under `runs/` are NORMAL, active runs — never classify them invalidated by name.
- Untracked `docs/handoffs/evidence/qbt-object-manifest/s1/stage-done-a-rows.txt` — leave it alone.
- Stage 5 ratchet landmines (from the packet): `finalReportBuilder.mjs` / `buildFinalReportPrompt` and `runFinalReport` are AT their baseline limits — new logic goes into the new modules (`reportFamilies.mjs`, `finalReportScopeRows.mjs`, `testObjectsTable.mjs`, `testObjectsTableIo.mjs`, `reportEnrichment.mjs`, `finalReportClose.mjs`, `campaignReport*.mjs`); `reproReportBuilder.mjs` must end ≤ 337 lines / `runReproReport` ≤ 66.
- `formatVerificationEvidence` must receive the `rendered` list, not all scenario results (S5 CI-1) — otherwise ~190 KB of excluded blocks reappear.
- `collectReportEnrichment` (Stage 8) is fail-OPEN on the objects facade; `readReportContext` (repro) stays fail-closed (S5 CI-3).
- `preserveOpenUrls` must touch only `open_url` fields; `env.url` and observations stay redacted (OD-S5-2).

## Next command to run

```bash
cd /Users/xuyin/.codex/worktrees/qbt-object-manifest/qa-skills && git switch fix/qbt-object-manifest-continuation-s5 && gh pr view --json url,state,mergeCommit
```

## Fresh-session prompt (paste verbatim)

> Stage 5 of `docs/plans/2026-09-16-qbt-object-manifest-and-continuation.md` is IMPLEMENTED on
> `fix/qbt-object-manifest-continuation-s5` (S5.1 `9df875739`, S5.2 `25e6c94e5`, S5.3
> `cf451289f`; packet rev 4 approved, checker `ready: true`). Read
> `docs/handoffs/2026-09-16-qbt-object-manifest-continuation.md` first. Worktree
> `/Users/xuyin/.codex/worktrees/qbt-object-manifest/qa-skills`. If the Stage 5 PR into
> `fix/qbt-object-manifest-continuation` (never `main`) is merged, run `/stage-done` for Stage 5
> using the evidence receipts in the handoff; otherwise address review comments on the PR. Do not
> touch other worktrees or `output/qa-browser-test/BCIN-9446/**`. Stage 5 is the last stage of the
> plan.
