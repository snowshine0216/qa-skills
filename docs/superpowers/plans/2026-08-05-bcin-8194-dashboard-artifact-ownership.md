# BCIN-8194 Dashboard Artifact Ownership and Runtime Provenance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:executing-plans` to execute this plan inline, task by task, with the review checkpoints below. Do not dispatch implementation subagents.

**Goal:** Make the run dashboard assign every BCIN-8194 artifact to its real producer, remove false Phase 5a missing-output findings, and prevent fresh Codex calls from completing without receipt-attested runtime/model provenance.

**Architecture:** Introduce one pure, producer-grounded QA-plan-orchestrator artifact ownership contract. Future runs emit that ownership into the append-only trace, while the dashboard applies the same contract as a clearly labelled read-time compatibility projection for immutable historical runs. Keep runtime identity receipt-first: historical calls without receipts remain unknown, while fresh Codex verification refuses to call missing receipt evidence complete.

**Tech Stack:** Node.js ESM, JSONL run traces, Vitest, the browser-native run dashboard, Playwright CLI, shell/JQ acceptance checks.

**Stage topology:** By explicit operator instruction, each stage is a sequential PR directly into `main`. Stage 1 branches from current `main`; Stage 2 branches from `main` after Stage 1 merges; Stage 3 branches from `main` after Stage 2 merges. This intentionally replaces the usual long-lived integration-branch topology.

## Global Constraints

- Use TDD: add a failing behavioral test before each implementation change.
- Do not mutate the archived BCIN-8194 run or fabricate historical trace rows or dispatch receipts.
- Do not run a full QA-plan-orchestrator pipeline; use the existing archived run read-only.
- A historical ownership projection must say `producer-attributed (historical)` and must never claim to be trace-declared.
- `risk_traceability_<feature>.json` ownership comes from its persisted `phase` field when the trace does not already name a producer.
- A relocated `.rejected-*` artifact is a real Phase output, not a missing promised output.
- A manifest that requests `dispatch_receipt_path` is not runtime-complete until that receipt validates.
- Preserve pure reducers: filesystem and JSON reads stay at the dashboard server/scan edge.
- Save visual evidence under `output/playwright/bcin-8194-dashboard-artifact-ownership/`.

## Context

- The affected run is `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-8194/runs/20260804T150842Z-d00df121`.
- The affected run records git SHA `9a04fc108bcf09a6f502c4737bfc31302a7e3cc4`.
- Recursive producer capture was added later in repository commit `cc82d73b073d6feff7a562d54c92fd33f65804b6`, so it cannot retroactively add declarations to this run.
- `skills/qa-plan-orchestrator/scripts/lib/cli/phaseDeclaredIo.mjs` currently declares only `qa_plan_final.md` as the deterministic Phase 7 output and resolves Phase 6 output from one closing disk round.
- `lib/run-trace/artifactLedger.mjs` treats the newest `present` observation as current state but does not preserve `relocated_to`; a later repeated `present:false` therefore makes deliberately archived Phase 5a artifacts look missing.
- The archived Phase 6 manifests request `*.dispatch-receipt.json`, but the parent dispatcher did not write those sidecars. The runtime/model cannot be reconstructed honestly from current profile files.
- The current archive contains 66 disk files shown as undeclared, including the artifacts named in the operator request and additional phase logs, validator records, dispatch receipts, and run-system metadata.

## Artifact ownership contract

| Owner | Required artifact families |
|---|---|
| `phase0` | `context/figma_frames/**`, the local-frame manifest, and sibling-evidence retrieval files written during setup |
| `phase1` | Phase 1 evidence outputs and their parent-written dispatch receipts |
| `phase4a` | `phase4a_subcategory_breakdown.json` and Phase 4a validation/log outputs |
| `phase5a` | `context/gesture_lint_*`, `context/validator_feedback_phase5a_*`, `context/phase5a_round_feedback.md`, `context/collapse_evidence_advisories.md`, `halt_phase5a.md`, Phase 5a post-validation output, and every review/refactor/draft/delta/notes/audit round including `.rejected-*` relocations |
| `phase6` | Every `coverage_preservation_audit_phase6_rN.json`, Phase 6 validation/log outputs, and `context/risk_traceability_*.json` when its persisted `phase` is `phase6` |
| `phase7` | `qa_plan_final.md`, timestamped final archives, `qa_plan_final.xmindmark`, `qa_plan_final.xmind`, `qa_execution_contract.json`, classifier staging/output/receipt files, `objects_to_create.json`, `objects_classifier_output.md`, `context/final_plan_summary_*`, `context/finalization_record_*`, `context/developer_smoke_test_*`, `halt_phase7.md`, `refine_evidence_manifest.json`, `suggestion_manifest.json`, and `improvement_suggestions.md` |
| Originating phase | `logs/<phase>-rN.log`, `eval/<phase>_post_validation.json`, prompts, manifests, and role receipts |
| Run system | `trace.jsonl`, `cost_events.jsonl`, `cost_report.json`, `cost_report.md`, and `run_report.json`; visible and explained, but not presented as material phase deliverables |

## Decisions likely to change

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Historical evidence | Apply a labelled, read-time producer projection | Append inferred events to the archived trace | Medium; the chosen design keeps historical evidence immutable |
| Dashboard origin vocabulary | Add `producer-attributed` and `run-system`; reserve `declared` for trace evidence | Collapse inferred ownership into `declared` | Low, but collapsing would overstate provenance |
| Multi-round outputs | Keep every round and its rejected relocation under the producing phase | Show only the last round | Low |
| Relocation state | Persist `relocated_to` and render `relocated/rejected` | Suppress the original row | Medium; suppression loses lineage |
| Risk traceability owner | Read the persisted `phase` field at the I/O edge | Hard-code Phase 6 from the filename | Low, but hard-coding is wrong for Phase 5a halts |
| Runtime gaps | Historical unknown remains unknown; fresh receipt-requesting calls must validate | Infer Codex from installed profiles | High provenance risk |
| Verification depth | Existing archive plus one minimal real Codex dispatch | Full BCIN-8194 rerun | Low |

## Assumptions and open questions

- The current dashboard visual structure remains; only ownership/source labels and relocation state are added.
- `improvement_suggestions.md` is shown as a Phase 7 post-finalization output because the QPO pipeline has no separate suggestion phase card and the operator explicitly assigned it to Phase 7.
- The dashboard server will be restarted on a separate port for verification; the existing process on port 4317 is not modified until the replacement is proven.
- No open question blocks implementation.

## Out of scope

- A full BCIN-8194 orchestrator rerun.
- Retroactive model attribution for receipt-less calls.
- Rewriting `trace.jsonl`, `run_report.json`, or any other archived run evidence.
- Unrelated dashboard layout or styling changes.
- Commit, push, PR creation, or merge unless separately requested.

The operator subsequently authorized commit, push, PR creation, and merging each verified stage PR directly into `main`; that authorization governs execution of this plan.

## File structure

- Create `skills/qa-plan-orchestrator/scripts/lib/cli/phaseArtifactOwnership.mjs`: pure relative-path and metadata-to-owner classification.
- Create `skills/qa-plan-orchestrator/scripts/test/cli/phaseArtifactOwnership.test.mjs`: exhaustive requested-path and zero-unexplained inventory tests.
- Create `tools/run-dashboard/artifactOwnership.mjs`: filesystem-edge adapter that reads only the metadata required by an ownership rule.
- Modify `tools/run-dashboard/skillRegistry.mjs`: register the QA-plan-orchestrator ownership resolver.
- Modify `tools/run-dashboard/runDirScan.mjs`: attach supplied ownership evidence to scanned rows without importing a skill.
- Modify `lib/run-trace/dashboard/viewModel.mjs`: project producer-attributed artifacts into phase attempts and the global ledger.
- Modify `lib/run-trace/artifactLedger.mjs`: preserve relocation state.
- Modify `skills/qa-plan-orchestrator/scripts/lib/cli/phaseDeclaredIo.mjs` and producer-owned output resolver modules: emit forward declarations for deterministic and round-indexed outputs.
- Modify `skills/qa-plan-orchestrator/scripts/lib/cost/costTrackerHook.mjs`: trace Phase 7 post-finalization outputs when they become present.
- Modify `skills/qa-plan-orchestrator/scripts/verification/bcin8194ExitReport.mjs`: require validated receipts for fresh receipt-requesting calls.
- Modify `tools/run-dashboard/static/core/format.mjs`: render actionable receipt-missing copy rather than the storage enum `unknown_runtime`.

## Stages

### Stage 1 — Producer ownership and historical projection

**Milestone:** Every physical file in the archived BCIN-8194 run is either attached to its producer, explicitly classified as run-system metadata, or reported as an unexplained artifact; every artifact named by the operator appears under the requested phase.

**Branch:** `codex/bcin-8194-dashboard-artifact-ownership-s1`

**Landed:** PR [#642](https://github.com/xuyin_mstr/qa-skills/pull/642), merge commit `1d2c7e6110f81229fad50ce472a3c7f635f71bd2`.

**Files touched:**

- `skills/qa-plan-orchestrator/scripts/lib/cli/phaseArtifactOwnership.mjs`
- `skills/qa-plan-orchestrator/scripts/test/cli/phaseArtifactOwnership.test.mjs`
- `tools/run-dashboard/artifactOwnership.mjs`
- `tools/run-dashboard/skillRegistry.mjs`
- `tools/run-dashboard/runDirScan.mjs`
- `tools/run-dashboard/server.mjs`
- `lib/run-trace/dashboard/viewModel.mjs`
- `lib/run-trace/tests/dashboardViewModel.test.mjs`
- `tools/run-dashboard/tests/runDirScan.test.mjs`
- `tools/run-dashboard/tests/server.test.mjs`

#### Task 1.1 — Write the ownership contract test first

- [x] Add a table-driven test containing every path named in the operator request.
- [x] Add an archived-inventory fixture containing the 66 currently undeclared relative paths from run `20260804T150842Z-d00df121`.
- [x] Assert the fixture produces zero unexplained material artifacts and that run-system files remain visible but do not become phase outputs.
- [x] Run the test and confirm it fails because `phaseArtifactOwnership.mjs` does not exist.

Interface to pin in the test:

```js
classifyQpoArtifact({
  relPath: 'context/risk_traceability_BCIN-8194.json',
  metadata: { phase: 'phase6' },
})
// => {
//   owner: 'phase6',
//   role: 'material',
//   source: 'producer_contract',
//   reason: 'risk traceability artifact persisted phase=phase6',
// }
```

Run:

```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/cli/phaseArtifactOwnership.test.mjs
```

Expected red result: module-not-found or missing classification assertions.

#### Task 1.2 — Implement pure artifact classification

- [x] Implement immutable, ordered rules for exact names and bounded regular expressions.
- [x] Reject traversal-shaped relative paths and return `null` for genuinely unknown paths.
- [x] Keep metadata-dependent risk ownership pure by accepting parsed metadata as an argument.
- [x] Re-run Task 1.1 until it passes.

#### Task 1.3 — Attach ownership at the dashboard I/O edge

- [x] Add an optional ownership callback to `scanRunDir`; the shared scanner must remain skill-agnostic.
- [x] Read `risk_traceability_*.json` metadata only in the QA-plan-orchestrator adapter and degrade to an unexplained artifact if JSON is unreadable.
- [x] Register the adapter in `skillRegistry.mjs` and pass it from `routeRun` into the scan.
- [x] Label projected historical rows `producer-attributed`, set `ownership_source: producer_contract`, and attach a producer-direction touch to the explicit Phase 5a/log attempt when encoded, otherwise to the resolved phase's final available attempt.
- [x] Do not override a real trace touch or a real trace declaration.

Projected row shape:

```js
{
  origin: 'producer-attributed',
  ownership_source: 'producer_contract',
  touched_by: [{ key: 'phase7::1', direction: 'out', ts: '<disk mtime>' }],
}
```

#### Task 1.4 — Prove phase placement through the real server boundary

- [x] Extend `server.test.mjs` with a temporary run containing Phase 0, 5a, 6, and 7 compatibility-projected files.
- [x] Assert `/api/run/...` places each file in both the global ledger and its owning attempt's output list.
- [x] Assert unknown material files remain `undeclared` so the compatibility layer cannot hide future omissions.

**Execution evidence (2026-08-05):** the first focused gate passed 358 tests; after pre-landing review hardening, 372 focused ownership/scanner/API/reducer tests passed. The full repository gate passed 17,854 Vitest tests with 12 skipped, 12 isolation suites, 151 Bats checks with 2 skipped, and 13 cleanup checks. The read-only archived-run API returned 61 `producer-attributed`, 5 `run-system`, 68 `declared`, 62 `referenced`, and 0 `undeclared` files; all 12 supplied frames are Phase 0 inputs and Phase5a logs r1/r2/r3 map to attempts 1/2/3. Desktop evidence is saved as `output/playwright/bcin-8194-dashboard-artifact-ownership/s1-phase0-frames.png` and `s1-phase7-outputs.png`; the 390×844 check is `s1-mobile-origin-filters.png`. The only browser-console error was the pre-existing 404 for `/favicon.ico`.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| S1-A1 | Ownership contract and archived inventory | `npx vitest run skills/qa-plan-orchestrator/scripts/test/cli/phaseArtifactOwnership.test.mjs` | Exit 0; zero unexplained material paths |
| S1-A2 | Scanner and API projection | `npx vitest run tools/run-dashboard/tests/runDirScan.test.mjs tools/run-dashboard/tests/server.test.mjs lib/run-trace/tests/dashboardViewModel.test.mjs` | Exit 0; all requested files appear under their owner |
| S1-A3 | Shared reducer purity | `npx vitest run lib/run-trace/tests/tracePurity.test.mjs` | Exit 0; no filesystem dependency enters the reducer |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| S1-E1 | Phase 0 supplied-frame inputs | Open the archived run, expand Phase 0 | All twelve `context/figma_frames/*.png` rows appear as Phase 0 inputs and say `producer-attributed (historical)` | `output/playwright/bcin-8194-dashboard-artifact-ownership/s1-phase0-frames.png` |
| S1-E2 | Phase 7 finalization outputs | Expand Phase 7 | XMind, XMindMark, execution contract, classifier, summaries, smoke test, halt, and improvement suggestions are visible without an undeclared label | `output/playwright/bcin-8194-dashboard-artifact-ownership/s1-phase7-outputs.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Every archived physical path is classified or explicitly unexplained | S1-A1 |
| Requested artifacts appear under their owning phase | S1-A2, S1-E1, S1-E2 |
| Historical inference does not masquerade as trace evidence | S1-A2, S1-E1 |

### Stage 2 — Forward declarations and relocation truth

**Milestone:** New traces declare every requested artifact at the producing boundary, all Phase 6 internal rounds remain visible, and rejected Phase 5a outputs render as relocated instead of missing.

**Branch:** `codex/bcin-8194-dashboard-artifact-ownership-s2`

**Landed:** PR [#644](https://github.com/xuyin_mstr/qa-skills/pull/644), merge commit `2e4bef9bb5aa22874be74b0f5ba89def4a7b34c1`.

**Files touched:**

- `skills/qa-plan-orchestrator/scripts/lib/cli/phaseDeclaredIo.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/phase0/phase0MaterialOutputs.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/reviewLoop/reviewRoundPaths.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/promptDrafting/phasePaths.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/final/phase7PlanPromotion.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/cost/costTrackerHook.mjs`
- `skills/qa-plan-orchestrator/scripts/test/cli/phaseDeclaredIo.test.mjs`
- `skills/qa-plan-orchestrator/scripts/test/cli/phaseTrace.test.mjs`
- `skills/qa-plan-orchestrator/scripts/test/cost/costTrackerHook.smoke.test.mjs`
- `lib/run-trace/artifactLedger.mjs`
- `lib/run-trace/tests/artifactLedger.test.mjs`
- `lib/run-trace/tests/report.test.mjs`

#### Task 2.1 — Reproduce missing deterministic and multi-round outputs

- [x] Add failing tests for Phase 0 frames, Phase 5a feedback/halt/lint, all Phase 6 audits, and every Phase 7 companion.
- [x] Seed Phase 6 rounds 1–3 under one stage attempt and assert all three audits become outputs.
- [x] Seed a completed suggestion manifest/output after Phase 7 closes and assert the post-finalization hook records them under Phase 7.

#### Task 2.2 — Share the ownership contract with forward tracing

- [x] Use the pure producer ownership contract for known deterministic paths.
- [x] Preserve recursive snapshot capture for dynamically named artifacts.
- [x] Add a terminal reconciliation that compares present physical paths with traced outputs and records any producer-owned path that the ordinary declaration table missed, including files already present at resume.
- [x] Do not declare absent conditional outputs merely because a filename pattern exists.

#### Task 2.3 — Make relocations first-class ledger state

- [x] Add a failing artifact-ledger test with the exact sequence: declared missing, relocation to `.rejected-*`, later repeated missing declaration.
- [x] Preserve `relocated_to` and prevent a later `present:false` restatement from turning the relocated source into `missing_required`.
- [x] Confirm a still-later `present:true` recreation supersedes the relocation and becomes present.
- [x] Project the source as `relocated/rejected` and the destination as a present Phase output; fresh runs reconcile the destination as declared at the producing boundary.

Regression sequence:

```js
[
  io({ path: '/run/context/review_delta_FEAT_phase5a_r1.md', declared: true, present: false }),
  io({
    path: '/run/context/review_delta_FEAT_phase5a_r1.md',
    declared: true,
    present: false,
    relocatedTo: '/run/context/review_delta_FEAT_phase5a_r1.md.rejected-20260804_160841Z',
  }),
  io({ path: '/run/context/review_delta_FEAT_phase5a_r1.md', declared: true, present: false }),
]
```

Expected projection: no missing violation; source state `relocated`; destination present under `phase5a`.

**Execution evidence (2026-08-05):** the initial Stage 2 red gate failed nine assertions covering Phase 0 pre-ingested frames, resumed Phase 5a/6/7 artifacts, the exact relocation/restatement/recreation sequence, and both suggestion-hook paths. After implementation and adversarial hardening, the final focused gate passed 421 tests across nine files, the timeout/ratchet follow-up passed 23 tests, and both `ratchet:trace` and `ratchet:qpo` passed (`32` trace calls across `17` modules, zero stale baseline entries). The full repository gate passed 17,890 Vitest tests with 12 skipped, 12 isolation suites, 151 Bats checks with 2 skipped, and 13 cleanup checks. Code review, silent-failure review, and adversarial review all returned PASS. The live read-only BCIN-8194 API returned `source:on_disk`, completeness pass with zero violations, 196 artifacts, 0 undeclared, 0 missing, all six Phase 5a r1 sources as `relocated` with exact `.rejected-*` destinations, all three Phase 6 audits present, all requested Phase 7 companions owned, and all 12 Figma frames under Phase 0. Final browser evidence is saved as `output/playwright/bcin-8194-dashboard-artifact-ownership/s2-final-phase5a-relocations.png`, `s2-final-phase7-outputs.png`, and `s2-final-mobile-relocation.png`; the browser console reported zero errors and zero warnings.

**Verification-depth decision:** mocks/temp runs are sufficient for producer-boundary and reducer invariants because all required archived bytes already exist and the historical run must remain immutable. They are supplemented by the real archived API and browser checks above. A full QPO rerun is unnecessary; Stage 3 still requires the planned minimal real Codex dispatch because receipt provenance cannot be proven by mock data alone.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| S2-A1 | Declared phase output contract | `npx vitest run skills/qa-plan-orchestrator/scripts/test/cli/phaseDeclaredIo*.test.mjs skills/qa-plan-orchestrator/scripts/test/cli/phaseTrace.test.mjs` | Exit 0; every requested future artifact is trace-declared when written |
| S2-A2 | Post-finalization suggestion ownership | `npx vitest run skills/qa-plan-orchestrator/scripts/test/cost/costTrackerHook.smoke.test.mjs` | Exit 0; suggestion manifest/output attach to Phase 7 |
| S2-A3 | Relocation ledger | `npx vitest run lib/run-trace/tests/artifactLedger.test.mjs lib/run-trace/tests/completeness.test.mjs lib/run-trace/tests/report.test.mjs` | Exit 0; relocated rows produce zero missing violations |
| S2-A4 | QPO trace architecture | `npm run ratchet:trace && npm run ratchet:qpo` | Both exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| S2-E1 | Phase 5a rejected round | Expand Phase 5a attempt 1 in the archived run | Review notes, review delta, draft, reviewer/refactor output, and audit say relocated/rejected; none says missing required | `output/playwright/bcin-8194-dashboard-artifact-ownership/s2-final-phase5a-relocations.png` |
| S2-E2 | Phase 6 internal rounds | Expand Phase 6 | `coverage_preservation_audit_phase6_r1.json`, `r2.json`, and `r3.json` are all visible under Phase 6 | `output/playwright/bcin-8194-dashboard-artifact-ownership/s2-phase6-rounds.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Future traces declare requested artifacts | S2-A1, S2-A2 |
| Every Phase 6 internal round remains visible | S2-A1, S2-E2 |
| Rejected Phase 5a outputs are not false missing outputs | S2-A3, S2-E1 |

### Stage 3 — Runtime provenance and real-run verification

**Milestone:** A fresh minimal Codex call renders a receipt-attested configured model, the historical receipt-less call renders an actionable honest unknown, and the real archived dashboard satisfies the complete artifact acceptance matrix without a full pipeline rerun.

**Branch:** `codex/bcin-8194-dashboard-artifact-ownership-s3`

**Landed:** PR [#645](https://github.com/xuyin_mstr/qa-skills/pull/645), merge commit `cd5a0e8eb225c28c73306e46a8020139ed88b038`.

**Files touched:**

- `skills/qa-plan-orchestrator/scripts/verification/bcin8194ExitReport.mjs`
- `skills/qa-plan-orchestrator/scripts/verification/bcin8194ExitSnapshot.mjs`
- `skills/qa-plan-orchestrator/scripts/verification/bcin8194DashboardAcceptance.mjs`
- `skills/qa-plan-orchestrator/scripts/test/verification/verifyBcin8194AnnotationExit.test.mjs`
- `skills/qa-plan-orchestrator/scripts/test/verification/bcin8194DashboardAcceptance.test.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/trace/llmModelResolution.mjs`
- `skills/qa-plan-orchestrator/scripts/lib/trace/llmReceiptProtocol.mjs`
- `tools/run-dashboard/static/core/format.mjs`
- `tools/run-dashboard/static/views/agent-calls.mjs`
- `tools/run-dashboard/tests/phaseCardRender.test.mjs`
- `docs/reference/codex-subagent-dispatch.md`
- `docs/handoffs/<date>-bcin-8194-dashboard-artifact-ownership.md`

#### Task 3.1 — Make missing receipts actionable and blocking for fresh receipt-aware calls

- [x] Add a failing verifier test: a completed call whose manifest requested `dispatch_receipt_path` but whose receipt is absent must fail the fresh-run provenance check.
- [x] Preserve legacy handling for manifests that never requested a receipt.
- [x] Change dashboard copy from `runtime unmeasured · unknown_runtime` to `dispatch receipt missing · model unknown` while retaining the machine value in the API.
- [x] Verify validated receipts still render `<model> receipt-attested`.

#### Task 3.2 — Run one minimal real Codex dispatch

- [x] Use an ignored verification directory and a one-request manifest targeting the repository `qa-reviewer` Codex role.
- [x] Dispatch the role through Codex, write the parent-attested receipt before publishing its output, and resume the small trace harness.
- [x] Confirm the dashboard API reports `runtime: codex`, `receipt_required: true`, `model_source: dispatch_receipt`, `receipt_status: validated`, and `model: gpt-5.6-sol`.
- [x] Keep the output and receipt only under `output/verification/bcin-8194-dashboard-artifact-ownership/runtime-receipt/`; do not add them to git.

This is deliberately a real dispatch rather than a mock because the defect is at the parent/runtime boundary. It does not execute the QA-plan-orchestrator pipeline.

#### Task 3.3 — Verify the existing archive read-only

- [x] Start the dashboard on port 4318 against `/Users/xuyin/Documents/Repository/qa-skills`.
- [x] Query the exact archived run through `/api/run/qa-plan-orchestrator/BCIN-8194/20260804T150842Z-d00df121`.
- [x] Assert all requested paths have their expected owner and no requested artifact remains `undeclared`.
- [x] Assert Phase 5a has zero false missing artifacts after relocation projection.
- [x] Assert the historical receipt-less Phase 6 call remains unknown with the actionable receipt-missing explanation.
- [x] Use the `playwright` skill and fresh snapshots to capture desktop and mobile evidence.

Server command:

```bash
node tools/run-dashboard/server.mjs --port 4318 --main-root /Users/xuyin/Documents/Repository/qa-skills
```

API capture command:

```bash
curl -fsS http://127.0.0.1:4318/api/run/qa-plan-orchestrator/BCIN-8194/20260804T150842Z-d00df121 \
  > output/verification/bcin-8194-dashboard-artifact-ownership/archived-run-detail.json
```

#### Task 3.4 — Run repository gates and record evidence

- [x] Run focused dashboard/trace/QPO suites.
- [x] Run both architecture ratchets.
- [x] Run `npm test` and record the exact pass/fail counts.
- [x] Write a handoff containing commands, results, evidence paths, remaining limitations, and the immutable historical-runtime caveat.

**Execution evidence (2026-08-05):** the final focused gate passed 700 tests across 16 files. `ratchet:trace` passed with 32 calls across 17 modules and zero improvable baseline entries; `ratchet:qpo` reported no regressions. The full repository gate passed 17,919 Vitest tests with 12 skipped, 12 poisoned-root isolation suites, 151 Bats checks with 2 skipped, and 13 cleanup checks. Independent code review and adversarial receipt-bypass review both returned PASS; the latter replayed manifest mutation, missing-manifest, forged runtime/model, malformed declaration, duplicate request, and receipt-marker downgrade cases. The immutable archived API acceptance command returned `{ "ok": true, "failures": [] }`. The real minimal Codex dispatch produced `gpt-5.6-sol` with `runtime: codex`, `receipt_required: true`, `model_source: dispatch_receipt`, and `receipt_status: validated`. Browser evidence is saved as `s3-desktop-complete.png`, `s3-mobile-complete.png`, `s3-historical-runtime-unknown.png`, and `s3-runtime-provenance.png` under the required Playwright output directory; the final browser console contained zero errors and zero warnings.

**Landed-service evidence:** the clean main checkout was fast-forwarded to documentation merge `117e770a266343952c0dc2936e302edb9a230e3e` and port 4317 was restarted from `VERSION 0.16.23.0`. Its archived-run API returned `source: on_disk`, completeness `pass`, 196 artifacts, 0 undeclared, and 0 missing; the same executable acceptance command returned no failures. A headed Playwright interaction opened the exact run, expanded Phase 6, and observed `dispatch receipt missing · model unknown`; the viewport is `output/playwright/bcin-8194-dashboard-artifact-ownership/s3-live-4317-runtime-unknown.png`. The only console entry was the pre-existing `/favicon.ico` 404.

**Verification-depth decision:** mocks and temporary runs are sufficient for producer matching, receipt folding, verifier failure modes, and UI copy because those are deterministic reducers and the complete archived byte set already exists. They are not sufficient for the parent/runtime handshake. Therefore verification also includes one minimal native Codex dispatch with a parent-written receipt plus one read-only acceptance pass over the immutable BCIN-8194 archive. A full QPO rerun would add cost and mutate the evidence set without covering a boundary not already exercised.

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| S3-A1 | Runtime receipt rules and rendering | `npx vitest run lib/run-trace/tests/dispatchReceipt.test.mjs skills/qa-plan-orchestrator/scripts/test/verification/verifyBcin8194AnnotationExit.test.mjs tools/run-dashboard/tests/phaseCardRender.test.mjs` | Exit 0; fresh missing receipt fails, validated receipt renders measured model |
| S3-A2 | Full focused regression | `npx vitest run skills/qa-plan-orchestrator/scripts/test/cli/phaseArtifactOwnership.test.mjs skills/qa-plan-orchestrator/scripts/test/cli/phaseDeclaredIo*.test.mjs skills/qa-plan-orchestrator/scripts/test/cli/phaseTrace.test.mjs lib/run-trace/tests/artifactLedger.test.mjs lib/run-trace/tests/completeness.test.mjs lib/run-trace/tests/dashboardViewModel.test.mjs tools/run-dashboard/tests/runDirScan.test.mjs tools/run-dashboard/tests/server.test.mjs tools/run-dashboard/tests/phaseCardRender.test.mjs` | Exit 0; zero failures |
| S3-A3 | Architecture ratchets | `npm run ratchet:trace && npm run ratchet:qpo` | Both exit 0 |
| S3-A4 | Repository gate | `npm test` | Exit 0; zero failures |
| S3-A5 | Real archived-run API | Inspect `output/verification/bcin-8194-dashboard-artifact-ownership/archived-run-detail.json` with the acceptance script added during Stage 3 | Exit 0; zero requested undeclared paths, zero false Phase 5a missing paths |
| S3-A6 | Real minimal receipt | Inspect the temporary receipt and API projection | Receipt schema validates; API returns `dispatch_receipt` and the configured Codex model |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What good looks like | Evidence artifact |
|---|---|---|---|---|
| S3-E1 | Complete desktop phase ownership | Open the archived run at 1440×1000; inspect Phases 0, 5a, 6, and 7 | Requested artifacts appear under correct phases; historical projection labels are readable; no false missing badges | `output/playwright/bcin-8194-dashboard-artifact-ownership/s3-desktop-complete.png` |
| S3-E2 | Mobile readability | Open the same run at 390×844 | Owner/source and relocation labels wrap without horizontal clipping | `output/playwright/bcin-8194-dashboard-artifact-ownership/s3-mobile-complete.png` |
| S3-E3 | Runtime provenance rows | Open the minimal receipt test run and the archived Phase 6 call | Fresh row says configured model + receipt-attested; historical row says receipt missing + model unknown | `output/playwright/bcin-8194-dashboard-artifact-ownership/s3-runtime-provenance.png`; `output/playwright/bcin-8194-dashboard-artifact-ownership/s3-historical-runtime-unknown.png` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Fresh Codex call is receipt-attested | S3-A1, S3-A6, S3-E3 |
| Historical call remains honestly unknown and actionable | S3-A1, S3-E3 |
| Existing archive satisfies the requested artifact matrix | S3-A2, S3-A5, S3-E1 |
| Desktop and mobile presentation remain usable | S3-E1, S3-E2 |
| Repository remains regression-clean | S3-A3, S3-A4 |

## Verification rationale

Mocks alone are insufficient. The previous synthetic artifact-capture tests passed while the real archived run still showed undeclared and false-missing rows. The verification strategy therefore uses three layers:

1. **Pure unit tests** isolate filename/metadata ownership and relocation folding.
2. **Sanitized integration fixtures** reproduce all archived path families without depending on a developer's absolute filesystem.
3. **Read-only real-run and real-dispatch checks** cover the two boundaries mocks cannot prove: the dashboard's actual scan of the existing archive and the Codex parent's receipt write before output publication.

A full BCIN-8194 pipeline rerun is unnecessary because the requested artifact bytes, trace records, relocation records, manifests, and missing-receipt condition already exist. The only missing evidence is a successful current parent/runtime receipt handshake, which one minimal native dispatch can prove at far lower cost.

## Final acceptance checklist

- [x] Phase 0 shows all supplied Figma frame files.
- [x] Phase 5a shows validator feedback, round feedback, gesture lint, halt, and every review/refactor round.
- [x] Phase 5a rejected round-1 artifacts are relocated, not missing.
- [x] Phase 6 shows preservation audits for rounds 1, 2, and 3.
- [x] `risk_traceability_BCIN-8194.json` belongs to Phase 6 in the archived run.
- [x] Phase 7 shows both final XMind artifacts, execution contract, classifier outputs/receipt, summaries, smoke test, halt, and improvement suggestions.
- [x] No requested material artifact remains unexplained or undeclared.
- [x] Run-system files are visible with an explicit system owner and are not mixed into material outputs.
- [x] Historical calls without receipts do not display a fabricated model.
- [x] One fresh minimal Codex call displays a receipt-attested configured model.
- [x] Focused tests, ratchets, and `npm test` all pass.
- [x] Desktop and mobile screenshots are captured and visually inspected.
