# qa-browser-test harvest clusters

Label: `wayfinder:map`

## Destination

Skill code in `qa-browser-test` and `strategy-test` implements the recurring harvest clusters so later runs of that shape no longer exhibit those defects: honest [[Run-level usage]] plus suggester input, a dispatch gate for non-product units, a shipped [[Lifetime allowlist]], envelope commit plus Stage 5 overlap, trimmed executor prompts, and run-scoped skip plus a real `knowledge_save`. Environment provisioning is out of scope.

## Notes

- Domain: `qa-browser-test`, `strategy-test`, [[Run-level usage]], [[Grok inherit]], [[Product defect]], [[Lifetime allowlist]], [[Execution lane]], [[Dispatch envelope]], [[Silent-child stall]], [[Executor preamble]], [[Per-unit stub]], [[Proven-absence stamp]], [[Capture failure]]. Use `CONTEXT.md`. Nested strategy-test `cost_report.json` stage rows stay v1 timing-only. Do not call “serial prefix” a feature.
- Consult every session: `CONTEXT.md`, `skills/qa-browser-test/SKILL.md`, `skills/strategy-test/SKILL.md`, `docs/adr/0029-dispatch-envelope-and-grok-inherit.md`, `docs/superpowers/specs/2026-04-23-strategy-test-cost-recording-design.md`, this map, and the four source files:
  - `output/qa-browser-test/BCED-5250/runs/20260818T133655Z-48b05b8f/improvement_suggestions.md`
  - `output/qa-browser-test/BCIN-9016/runs/20260819T054010Z-011416a8/improvement_suggestions.md`
  - `output/qa-browser-test/BCIN-9122/runs/20260821T040200Z-1157f3eb/improvement_suggestions.md`
  - `output/qa-browser-test/BCVE-8232/runs/20260820T052031Z-d64ac66c/improvement_suggestions.md`
- This effort **includes** implementation after the spec tickets. Implement on `wayfinder/qbt-improvement-clusters` from `main`. Do not stack on `wayfinder/qpo-v5-product-replace`. Do not implement on `main`.
- Parent stays orchestrator. Code slices go to an `implementer`. HITL tickets use `/grilling` and `/domain-modeling`.
- Skill code only. Do not provision `tec-l-1183620` pool slots, last-used project `ab`, `editor-ineligible`, `bi_web`, or nowrite users.
- Sibling map: [qa-plan-orchestrator harvest clusters](../qpo-improvement-clusters/map.md). Do not pull QPO clusters onto this map.

## Decisions so far

- Destination grilling (this charting session, no ticket) — two maps; decisions then ship; recurring significant clusters only; skill code only; keep v1 nested cost_report rows; fix metering and the suggester; dispatch gate for non-product units; C3 allowlist ships in qa-browser-test; commit + Stage 5 overlap (not a 5-wide-from-01 rewrite); trim executor prompts without requiring cache_read; run-scoped skip plus a real `knowledge_save`; implement on `wayfinder/qbt-improvement-clusters` from `main`.
- [What matrix status does the dispatch gate assign?](issues/05-what-matrix-status-does-the-dispatch-gate-assign.md) — skip spawn; charter and forbade-create are `out_of_scope` (`CHARTER_EXCLUDED` / `FIXTURE_CREATE_FORBIDDEN`); missing slot is `unsupported` (`MISSING_ENV_SLOT`, v3 `unavailable`); orchestrator writes the result; fail closed only on a closed-list operator/CLI token; Stage 5 never stamps `created` with a null id.
- [Why did harvest runs go 1-wide then 5-wide?](issues/01-why-harvest-runs-went-1-wide-then-5-wide.md) — no warmup prefix; BCED/BCIN-9016 flipped `QA_BROWSER_LANES` mid-run; BCVE/BCIN-9122 were 5-wide from unit 01 (inter-wave idle). Findings: `research/qbt-lane-width-harvest`.
- [What token fields can Grok inherit report into Run-level usage?](issues/02-what-token-fields-can-grok-inherit-report.md) — no child meter; stamp model from the receipt; `prompt_not_found` is a late re-commit after batch-file overwrite. Findings: `research/qbt-grok-usage-fields`.
- [Which C3 titles are lifetime noise across the four harvest runs?](issues/03-which-c3-titles-are-lifetime-noise.md) — 802/1173 surviving rows; twelve `applyAllowlist` rules; keep googlesheets/Share/socket.io/save/Mosaic/tryFocus. Findings: `research/qbt-c3-lifetime-titles`.
- [What Run-level usage contract replaces opus estimates?](issues/04-what-run-level-usage-contract-replaces-opus-estimates.md) — `estimated_chars_div_4`; model from parent-attested receipt; attempt-prompt fallback; USD unmeasurable without a rate row; one estimator (drop `estimated_backfill`); suggester reads `run_usage.json` + Cost Summary; no nested stage tokens.
- [Which lifetime signatures ship in the C3 allowlist?](issues/06-which-lifetime-signatures-ship-in-the-c3-allowlist.md) — twelve-rule qa-browser-test [[Lifetime allowlist]]; leftover-`ab` `preDefined` allowlisted; googlesheets/Share/save stay visible; Stage 8 plus writer contract; T1 stays separate.
- [When is scenario_end committed, and what envelope timeout unblocks a silent child?](issues/07-when-is-scenario-end-committed.md) — commit on valid `output_path` (not child return); [[Silent-child stall]] 45 min on that file only then redispatch / `RETRY_EXHAUSTED`; slot-fill; Stage 5 overlap on `o1`..`oN` as default user; I-Server stays fog.
- [What stays in the executor preamble vs the per-unit stub?](issues/08-what-stays-in-the-executor-preamble.md) — one concatenated `task` (no `cache_read`); [[Executor preamble]] vs [[Per-unit stub]]; GAP-2607 token-gated as a whole block; screenshot hop is orchestrator glue; output skeleton; leftovers not a stub field.
- [What is the run-scoped skip stamp, and what makes knowledge_save a real stage?](issues/09-what-is-the-run-scoped-skip-and-knowledge-save-contract.md) — [[Proven-absence stamp]] registry; Pause rule only; pause-only skip-spawn (`PROVEN_ABSENCE`); mixed drop+inject; `knowledge_save` stays finalize; force-promote three classes vs git HEAD; [[Capture failure]] is instrumentation.

## Not yet specified

- Google Sheets circuit-break; I-Server run-wide pause; playwright-cli screenshot run-dir root; auto-advance `user_plan_approval`.
- Per-dossier GAP-2607 matching (Format-UI vs AM Move-to vs group Move-to independently). Gate transient-errors / C3 off non-editor units.
- SQL-view hydrate wait cap; lane-owned Save-As copies for mutating CS-3 units.
- Whether `qa-plan-orchestrator` should stop authoring exclusion units as browser scenarios (belongs with the sibling map if it graduates).
- Leftover-project `ab` recovery as a strategy-test topic (C3 title is allowlisted).
- Drop [[Lifetime allowlist]] matches before the executor serializes `defect_candidates[]`.
- Extra BCED-only Home cover hosts on the [[Lifetime allowlist]].

## Out of scope

- Provisioning Environment Pool slots, last-used project `ab`, `editor-ineligible`, `bi_web`, or nowrite accounts.
- Reopening the 2026-04-23 v1 constraint so nested strategy-test stage rows carry per-stage tokens.
- Requiring prompt `cache_read` on Grok inherit children.
- Forcing 5-wide dispatch from unit 01 as a scheduler rewrite.
- Literal 1:1 of every harvest line, including minors.
- Env-keyed C3 allowlists under `environments/<id>/`.
- Implementing on `main` or on `wayfinder/qpo-v5-product-replace`.
