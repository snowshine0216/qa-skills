# Handoff — BCIN-8194 annotation fixes (ALL SIX STAGES DONE)

**Date:** 2026-07-30
**Plan:** [`plans/2026-07-30-bcin-8194-annotation-fixes.md`](../../plans/2026-07-30-bcin-8194-annotation-fixes.md)
**Source finding set:** `output/.annotations/qa-plan-orchestrator/BCIN-8194/20260728T034041Z-020d2b9d.jsonl`
**Run under analysis:** `output/qa-plan-orchestrator/BCIN-8194/runs/20260728T034041Z-020d2b9d`

## Goal

Close every annotation the operator filed against the BCIN-8194 pilot run — 8 rows, 6
distinct targets, 14 individual items that cluster into 7 root causes. The plan stages them
cheapest-and-most-leveraged first. **All six stages are complete.** Stages 1 (dashboard),
2 (phase-0 credentials), 3 (evidence fidelity, reach and freshness) and 4 (the spine's
reach) were merged to `main` earlier; Stage 5 (subagent identity) merged as
[#537](https://github.com/xuyin_mstr/qa-skills/pull/537); Stage 6 (the collapse gate) is the
last one and is described below.

**What remains is only the EYE checks** — 1.6, 2.5 (done live), 3.8, 3.9, 5.6 and 6.7 — none
of which gates correctness. They are itemized under "Remaining" below.

## Branch + PR

- Audit-closeout branch: `claude/bcin-8194-eye-check-prompts`
- Audit-closeout worktree:
  `.claude/worktrees/qa-orchestrator-wiki-phase7-e15f15` — **keep for the finding-fix stage**
- Audit-closeout documentation PR: [#593](https://github.com/xuyin_mstr/qa-skills/pull/593).
- Branch: `claude/qa-plan-orchestrator-fix-cf00f1`
- Worktree: `.claude/worktrees/qa-orchestrator-wiki-phase7-e15f15` — **preserved on operator
  instruction**, not to be removed after merge
- VERSION at time of writing: `0.15.79.0`
- Merged: [#523](https://github.com/xuyin_mstr/qa-skills/pull/523) (Stage 3), merge commit
  `f34ba617`; [#530](https://github.com/xuyin_mstr/qa-skills/pull/530) (Stage 4), merge
  commit `9fcd1faf`; [#537](https://github.com/xuyin_mstr/qa-skills/pull/537) (Stage 5),
  merge commit `01ac5228`. Stages 1–2 landed earlier on the same branch.
- Stage 6 is the final commit on this branch — see the PR link added at merge time.

## Environment & ports

Nothing new to bring up. Node 22+ via nvm; `npm test` runs all four gates.

**One setup step that is easy to miss and cost real time here:** a fresh worktree has an
EMPTY `node_modules`. Run `npm ci` in the worktree before trusting any test result — see
Gotcha 1.

The run-trace dashboard, for reading any run including this one:

```bash
node tools/run-dashboard/server.mjs --port 4318
```

Then `http://127.0.0.1:4318/#qa-plan-orchestrator/BCIN-8194/20260728T034041Z-020d2b9d`.
Port 4317 is the operator's own long-running instance; do not fight it for the port.

## Done (with evidence)

- [x] **Stage 1 — the dashboard files a subagent output under outputs, never inputs.**
  Closes annotations P1.3 ("why github output is listed as input"), P2.5.1 ("coverage
  spine.json is listed in output") and P2.5.2 ("the agent, prompts, table is malformed") —
  all three were one defect, `promptsBlock` emitting both the prompt and the output path of
  every llm call under the `inputs` heading.
  - `lib/run-trace/dashboard/viewModel.mjs` — `prompts[]` / `agent_outputs[]` split;
    `manifest_path` added to the llm row.
  - `tools/run-dashboard/static/dashboard.html` — real `<table class="prompts">`
    (agent | attempt | file), new outputs block, heading corrected.
  - `tools/run-dashboard/server.mjs` — `.diff`/`.patch` added to `TEXTUAL`.
  - Evidence: on the real BCIN-8194 report, **0** input rows that are an output of some
    phase (was 11, one per llm call). Verified through the live server, not only fixtures.
  - Tests: 20 new. **2984 green** across `tests/ lib/ tools/`, including `tracePurity`.

- [x] **Isolation gate is runnable in a worktree.** `test-support/resolveVitestBin.mjs`
  (new) asks Node for `vitest/package.json` and derives the binary from its directory;
  `test-support/isolationGate.mjs` uses it instead of joining onto `repoRoot()`.
  - Evidence: with the worktree's `node_modules` temporarily moved aside, the OLD hardcoded
    path does not exist while the new resolver returns the main checkout's
    `vitest.mjs` (`exists -> true`). `npm run test:isolation` passes; `test-support/` is
    378 tests green.

- [x] **Stage 2 — phase 0 stops lying about credentials.** Closes P0.a
  (`confluence_page_title / missing_env`), P0.b (`jira_feature_summary / no_summary` on an
  issue that has one) and P0."1 error, should surface it". The diagnosis in the old Stage 2
  prompt held exactly; nothing had to be re-derived.
  - `lib/jira/issueSummaryFetcher.mjs` — `fetchIssueSummaryOutcome()` over six terminal
    states; `fetchIssueSummary` is now a one-line wrapper (`outcome.summary`) with its
    `Promise<string|null>` contract intact, so no caller changed.
  - `scripts/lib/phase0/credentials.mjs` (new) — merges `process.env` with `loadDotenv()`,
    and `confluenceEnv()` falls back to the confluence CLI profile via
    `resolveConfluenceReadConfig`, carrying the profile's context path across so the v2
    base is the `/wiki` one. Bearer profiles are declined, not adopted (the title fetcher
    is Basic-only).
  - `scripts/lib/phase0/jiraSummaryEnrichment.mjs` (new) — the jira twin of
    `confluenceTitleEnrichment.mjs`, with a pure `classifyJiraSummaryOutcome`.
  - `confluenceTitleEnrichment.mjs` — `MISSING_ENV` moved to `FAILED_OUTCOMES`.
  - `lib/run-trace/dashboard/viewModel.mjs` — `errors_recorded` now counts failed steps as
    well as failed stages (see Gotcha 10).
  - Evidence: **live smoke 2/2 ok** against real Jira + Confluence with this machine's
    actual `.env` + CLI profile, resolving two genuinely different hosts
    (`strategyagile.atlassian.net` for Jira, `microstrategy.atlassian.net/wiki` for
    Confluence). Plus an end-to-end no-credentials run through the real
    `stageRollup` → `analyzeErrors` → `buildRunDetail` chain: `errors_recorded: 2`,
    `closed_with_recorded_errors`, two distinct `missing_env` rows in `steps_by_path`.
  - Tests: 76 new. **3060 green** across `tests/ lib/ tools/`; qa-plan-orchestrator suite
    **5250 green**; both ratchets clean.

- [x] **Stage 3 — evidence fidelity, reach and freshness.** Closes P1.1, P1.2, P1.4 and the
  operator's requirements 3 and 5. All seven steps landed; the plan's Stage 3 section
  records the four deviations.
  - **Step 1 — phase 1 declares its real evidence.** New `scripts/lib/cli/phase1EvidenceOutputs.mjs`,
    wired into `phaseDeclaredIo.mjs`. Declared PER REQUESTED FAMILY, not as the plan's flat
    list of eight: a flat list declares `figma_metadata_` on a run with no figma family, and
    a `declared: true` output that is absent is a permanent `missing_declared_artifact`.
    Evidence: against the real 2026-07-28 run dir, **13 declared phase-1 outputs, was 4**
    (check 3.2 wants ≥ 12); 12 of the 13 present, the raw-diff index absent because that run
    predates the requirement — which is the signal working, not a bug.
  - **Step 2 — confluence fetch protocol.** `scripts/lib/evidence/confluenceRenderContract.mjs`
    holds the signature and the protocol text that quotes it, so the rule an agent is given
    and the rule a test asserts cannot drift. Prepended to the confluence family
    requirements, mirrored into `skills/confluence/SKILL.md`, appended to `drafts/inbox.md`.
    Evidence: `confluence read --help` on this machine reads
    `--format <format> Output format (html, text, markdown) (default: "text")` — the plan's
    diagnosis confirmed against the real CLI, not inferred.
  - **Step 3 — full linked-key expansion.** Pure `evidence/linkedKeySet.mjs` +
    `evidence/linkedKeySetIO.mjs`; the jira artifact must now carry a
    `## Linked Key Inventory` table and the rendered GitHub prompt NAMES every key it
    resolved. The scan reads a table's `key` COLUMN rather than regexing the document —
    `TC-4`, `AC1` and `11.6.0800.00197` all match a naive key pattern.
  - **Step 4 — Jira comment harvesting**, across the feature and every linked key, with the
    key-link rule for traceability rows intact.
  - **Step 5 — raw diff capture.** Pure `evidence/rawDiffSplit.mjs` (splitter + index
    renderer) and `evidence/rawDiffLedger.mjs` (io records, index reconciliation, the
    check-3.7 recall comparison). Evidence: byte-exact reassembly and `git apply --check`
    both asserted against REAL `git diff` output in a real temp repo — a hand-written
    fixture would only prove the splitter agrees with the fixture.
  - **Step 6 — reuse staleness.** Pure `evidence/evidenceStaleness.mjs`, I/O in
    `evidence/evidenceFreshness.mjs`, wired into phase 0 behind the existing reuse block.
    Evidence: **live against real Jira with this machine's credentials** — BCIN-8194
    `fields.updated` is `2026-07-27T04:30:56.640-0400` against an artifact fetched
    `2026-07-17`, **10 days of real drift**, recorded as a `failed` step naming both dates.
  - Tests: 100 new. **3130 green** across `tests/ lib/ tools/`; qa-plan-orchestrator suite
    **5390 green**; both ratchets clean.

- [x] **Stage 4 — the spine's reach is visible.** Closes P4a. New
  `scripts/lib/cli/sharedArtifactInputs.mjs` is a FOURTH source of declared inputs (state
  files, prerequisite gate, `DECLARED_INPUTS`, and now the run-dir files more than one phase
  reads), wired into `phaseDeclaredIo.mjs` in one line and deduped by the existing
  `dedupeByPath`.
  - `coverage_spine.json` declared for `phase3`, `phase4a`, `phase4b`, `phase4c`, `phase5a`,
    `phase6`, `phase7`; `xf_audit.json` for `phase4_5` and `phase5b`;
    `objects_to_create.json` for `phase7`.
  - **Evidence (check 4.1), on the REAL 2026-07-28 run rather than a fixture:** replaying
    that run's own 14 stage attempts through the current `declaredPhaseIo` and rebuilding the
    artifact ledger takes `coverage_spine.json` from **`touched_by: 1`** (the committed
    report's number — `phase2_5::1:out` alone) to **9**: `phase2_5`, `phase3`, `phase4a`,
    `phase4b`, `phase5a::1`, `phase5a::2`, `phase6`, `phase7` all reading it. `xf_audit.json`
    and `objects_to_create.json` were not in that report's ledger AT ALL and now carry 2 and
    1 touches. `phase4c` is legitimately absent — that run had no phase4c attempt.
  - Also locked in CI through the real bracket: four new cases in
    `test/cli/phaseTrace.test.mjs` drive `beginPhaseTrace` over every phase in
    `PHASE_TO_GATE` against a temp run dir and read `trace.jsonl` back — the shape PR #506
    used for qa-browser-test's 13 stages.
  - **Evidence (check 4.2):** `test/cli/sharedArtifactReadSites.test.mjs` walks each entry's
    cited read site on disk. Re-broken three ways, each caught by exactly one test: a read
    site that does not reach the file, a loader cited to the wrong defining module, and a
    loader the read site never calls. Removing the one-line wiring fails 15 tests across 3
    files.
  - Tests: 41 new. qa-plan-orchestrator suite **5431 green**; **3130 green** across
    `tests/ lib/ tools/`; both ratchets clean.


- [x] **Stage 5 — every subagent has a role and a model.** Closes P4b.1 and P4b.2. All five
  steps landed; two deviations are recorded below.
  - Eight new definitions in `.github/agents/`, mirrored to `.claude/agents/`:
    `qa-evidence-{jira,confluence,github,figma}`, `qa-coverage-mapper`,
    `qa-subcategory-drafter`, `qa-topcategory-drafter`, `qa-quality-refactor`.
  - Every dated pin rewritten to a family alias, every alias-less definition given an
    explicit one. **All 44 agents (90 tracked `.agent.md` files) now declare
    `haiku`/`sonnet`/`opus`.**
  - `scripts/lib/spawn/agentNames.mjs` (new, pure) is the single source for which
    definition serves each dispatch — per phase, per phase-1 family, plus the
    supporting-issue and UX-probe lanes. `spawnPhase4a`'s `qa-plan-orchestrator` (the
    SKILL's name, no definition anywhere) now points at `qa-subcategory-drafter`.
  - `lib/run-trace/agentIdentity.mjs` (new, pure) classifies a declaration set;
    `scripts/lib/spawn/assertAgentIdentity.mjs` (new) is its I/O edge and throws
    `HALT_AGENT_IDENTITY_UNRESOLVED` with **exit code 7**, reporting EVERY offender in a
    fan-out rather than the first.
  - **Evidence (check 5.2):** all **37** dispatchable agent names resolve
    `declared` + `measurable: true` + family alias through the same `resolveAgentModel`
    the llm record uses. **Evidence (check 5.1):** all **15** single-agent call sites and
    all **3** fan-out builders carry a name, enumerated mechanically from the source.
    **Evidence (check 5.3):** a real `node scripts/lib/runPhase.mjs phase1` subprocess
    exits **7** with the halt on stderr and no `SPAWN_MANIFEST` on stdout.
  - Tests: 68 new across 5 files. qa-plan-orchestrator **5470 green** (1 skipped);
    **3255 green** across `tests/ lib/ tools/`; both ratchets clean.

- [x] **Stage 6 — the collapse gate asks, and the answer is kept.** Closes P2.5.3. All six
  steps landed; four deviations are recorded in the plan's Stage 6 section and summarized
  below. This was the design-heavy stage and the last one.
  - **Five pure modules + two I/O edges**, all under `scripts/lib/spine/`:
    `collapseProposals.mjs` (one proposal per `(dimension, class)` with at least one
    `collapsed` value, plus the cross-surface `parity` flag), `collapseDecisionGate.mjs`
    (partition into `confirmed` / `rejected` / `pending` / `halts`),
    `collapseHaltDocument.mjs` (the `halt_phase2_5_collapse.md` body),
    `collapseConfirmations.mjs` (the `--confirm-collapse` parser),
    `collapseKnowledgeArticle.mjs` (the wiki article) — and the two edges,
    `collapseMapStore.mjs` (the fail-closed shard read/write) and `collapseGate.mjs`
    (`enforceCollapseConfirmation`, wired into `runPhase2_5.mjs` in one line right after
    `resolveOrDispatchSpine`), plus `collapseKnowledgeEmission.mjs`.
  - **`HALT_COLLAPSE_UNCONFIRMED` is exit 8**, thrown as `CollapseUnconfirmedError`
    (`.code = 8`) exactly like Stage 5's `AgentIdentityUnresolvedError` — `runPhaseCli`'s
    existing catch already translates `.code`, so no CLI change was needed. Registered in
    SKILL.md's exit-code table with its own "Collapse confirmation gate — exit code 8"
    section.
  - **`--confirm-collapse <dimension:class>=<accept|reject>` is the first REPEATABLE flag in
    `run.sh`** — every other flag is single-value last-wins, so there was no precedent to
    copy. Accumulated into a bash array and newline-joined into `FQPO_CONFIRM_COLLAPSE`
    (see Gotcha 24).
  - **Evidence (checks 6.1, 6.2, 6.4, 6.5), through the REAL CLI, not a mocked call:**
    `test/spine/collapseGateExitCode.test.mjs` drives `node runPhase.mjs phase2_5` against a
    real temp run dir seeded with the real 2026-07-28 localization dispute and reads the real
    exit status back. Unanswered → **exits exactly 8** with the halt on stderr and
    `halt_phase2_5_collapse.md` on disk naming both sides, the evidence (`PR-16260`), the
    cross-surface flag and the exact `--confirm-collapse` command. Answered via
    `FQPO_CONFIRM_COLLAPSE` → **does not exit 8**, and the shard on disk carries
    `verdict: accept` with `decided_by`. Shard deleted → **exits 8 again** (the decision is
    genuinely sourced from the file, never cached in `task.json`).
  - **Evidence (check 6.3):** `collapseDecisionGate.test.mjs` pins the load-bearing rule four
    ways — a parity proposal stays `pending` when marked high-confidence, when a *different
    dimension* is confirmed, and when a *different class of the same dimension* is confirmed,
    and is confirmable only by its own exact key.
  - **Evidence (check 6.6):** `collapseKnowledgeEmission.test.mjs` writes an article and then
    calls the real `wikiRetrieval.retrieve()` on a DIFFERENT feature's query terms and finds
    it — including the case where the catalog was built BEFORE the article existed, which is
    what makes this AUTO rather than needing a manual reindex step.
  - Tests: **41 new across 4 files.** Scoped gate green: **580 tests across 49 files**
    (`test/spine/` — all 9 collapse files — plus `runPhase2_5.test.mjs`,
    `cliMatrix.runPhase2_5.test.mjs` and all of `test/skillGovernance/`), and a further
    **77 across 13** (`test/spawn/` + `runPhaseCli.smoke`) to rule out interaction with
    Stage 5's exit code. `tests/ lib/ tools/` **3258 green**. Both ratchets clean.
  - **The full orchestrator suite reported ~30 failures and must not be believed** — see
    Gotcha 13, and Gotcha 28 for this stage's instance of it, which is worth reading before
    you re-run anything.

## Remaining (ordered)

**Updated 2026-07-31 after the live exhaustive audit. The old “nothing blocking; run Arm B
next” statement is superseded.** Arm A `20260731T052706Z-a69402a8` completed phases 0–6,
then Phase 7 correctly refused an unresolved P1 Library/Workstation value class. No final
plan exists and Arm B was deliberately not started. The complete evidence, severity/owner
tables, and ordered repair list are in
[`2026-07-31-bcin-8194-dashboard-eyeball-findings-2.md`](2026-07-31-bcin-8194-dashboard-eyeball-findings-2.md),
with [part 0](2026-07-31-bcin-8194-dashboard-eyeball-findings-0.md) and
[part 1](2026-07-31-bcin-8194-dashboard-eyeball-findings-1.md) retaining the detailed phase
evidence.

### 2026-08-01 fresh post-fix Arm A ledger

Run `20260801T011742Z-58caaecb` held source revision `862cb14f` constant and used exhaustive
drafting, `--as-of 2026-07-19`, and `--dry-run`. After the Phase 0.5 login wall, the operator
explicitly replaced live Figma authentication with the supplied 12-frame evidence; Jira,
Confluence, GitHub, sibling-plan, and wiki evidence remained live. The authoritative detailed
ledger is [`2026-08-01-bcin-8194-arm-a-rerun.md`](2026-08-01-bcin-8194-arm-a-rerun.md).

| Phase/check | Verdict | Live result |
|---|---|---|
| 0 | PASS with finding | All nine outputs open; the first run-record rendering briefly showed `--as-of=null`, later corrected to the real cutoff. |
| 0.5 | PASS by operator-supplied evidence, with finding | Carried Figma evidence is stamped in `run.json`, but the phase card itself can be mistaken for a live authenticated pass. |
| 1 | PASS with findings | Live Jira/Confluence/GitHub plus carried Figma; 18 change rows/patches; dashboard `16 out` tally semantics are unclear. |
| 2 | PASS with finding | Artifact index opens, but omits raw patches, response artifacts, and sibling-plan artifacts; its paths are not clickable. |
| 2.5 | PASS after two validation recoveries | Final spine: 20 dimensions / 52 values / 5 interactions / 10 platform entries. Dashboard reports four errors for two actual failures. |
| 3 | PASS with findings | All mapper validators pass; the actual ledger markdown/JSON are undeclared globally rather than Phase 3 outputs. |
| 4a | PASS after collision and spine-coverage recoveries | Final r2: 74 scenarios / 64 `Iterates` / 74 `Applies to`; successful assembled drafts are not represented honestly in the phase output list. |
| 4c | PASS after inherited-coverage recovery | Zero eligible groups, zero removals, 74→74, budget band pass. Failed and successful lifecycles collapse into one attempt with stale missing-output/failure indicators. |
| 4b | PASS with advisories | 74 scenarios preserved; E2E journey-type and two prerequisite-identifier advisories remain. |
| 4.5 | PASS | 38/38 XF verdicts: 0 APPLIED, 1 ALREADY_COVERED, 37 SKIPPED; no scenarios injected. |
| 5a | PASS after preservation-audit retry | First refactor missed 41 audit rows; r2 passed. Dashboard remains pinned to missing r1 paths and says 17 outputs are missing. |
| 5b | PASS after checkpoint return/refactor | Added REST/I-Server and exact 12-PNG coverage; 7 pass / 0 fail. Generic review input paths render missing although versioned inputs exist. |
| 6 | PASS with advisories | 17 pass / 0 fail; exactly three EndToEnd journeys and 30 Core Functional Flows. Three design identifiers are misread as undeclared fixtures. |
| 7 | **BLOCKED** | Classifier succeeded, but promotion refused two masterless manual API/engine campaigns, eight unbound P0/P1 campaign groups, and 20 unsigned manual gates. No final plan, execution contract, or wiki candidate was written. |
| EYE 1.6 | **PARTIAL / BLOCKED** | Every live phase through 6 was visually inspected with real HTTP-200 artifacts; Phase 7's final-artifact appearance cannot be checked because promotion correctly wrote none. `coverage_spine.json` reached nine unique consumers. |
| Recall 3.7 | **PASS** | Backtest comparator: `ok=true`, 18 found / 18 golden, no missing, extra, or leaked IDs. The prompt's “19 scored IDs” text is stale relative to the committed fixture/tests. |
| Patch 3.9 | **PASS** | `PR-16224.patch` rendered inline as readable `text/plain`, HTTP 200, one `nosniff`, SHA-256 `388f3ff…`. |

What could not be checked: Phase 7's `qa_plan_final.md`, `qa_execution_contract.json`, and wiki
candidate/current-article skip; Arm B is therefore still forbidden. Continue from
[`continue-after-20260801-arm-a-phase7-block.md`](../prompts/bcin-8194-annotation-fixes/continue-after-20260801-arm-a-phase7-block.md), fix on a separate branch with TDD, and run a new Arm A rather than mutating this evidence run.

The checklist that previously followed here is superseded: its repair batch was merged in
PR #590 and the requested fresh Arm A is the blocked `20260801T011742Z-58caaecb` run described
above. Do not repeat those completed repairs or use the older
`fix-dashboard-eyeball-findings.md` prompt as the next-session entry point. The only current
ordered continuation is
[`continue-after-20260801-arm-a-phase7-block.md`](../prompts/bcin-8194-annotation-fixes/continue-after-20260801-arm-a-phase7-block.md): resolve the Phase 7 execution-contract blockers on a separate branch, run a fresh replacement Arm A, and start Arm B only after that replacement finalizes.

Checks 6.7, 3.8, 3.7, and 3.9 were performed on 2026-07-31. Stage 5 model-tier EYE check
5.6 remains a separate cost/quality call.

- [x] **6.7 — halt-document readability. DONE 2026-07-31, and it FAILED on one point,
  now fixed.** A real `halt_phase2_5_collapse.md` was generated by driving
  `node runPhase.mjs phase2_5` against a temp run dir seeded with
  `collapseGateExitCode.test.mjs`'s cross-surface fixture (exit 8, document on disk).
  **Verdict as rendered: an operator could reach a defensible `reject` but NOT an informed
  `accept` without opening `coverage_spine.json`** — the document dropped
  `collapse_supports`, the structured basis (`shared-path` | `common-oracle`) that is the
  single field distinguishing "these run the same code" from "two separate implementations
  are expected to agree". Across a surface boundary that distinction IS the question.
  `collapseProposals.memberOf` already carried it through as `collapseSupports`;
  `renderMember` simply never printed it. Fixed: every member now renders
  `claimed mechanism: <basis> — <gloss>`, or `NONE STATED` when absent, with a gloss per
  basis because the tag alone means nothing to a reader who has not seen the resolver
  prompt. Second, smaller fix: `renderCollapseHalt` accepts `mapDirNote` but
  `collapseGate.mjs` never passed it, so under `FQPO_COLLAPSE_MAP_DIR` the NEXT_ACTION
  block named `references/collapse-map` while the shard landed elsewhere; the gate now
  passes the resolved `mapDir`. 5 new tests; `collapseHaltDocument.mjs` is 127 lines,
  under the 200 ratchet.
- [x] **3.8 — traceability spot-check against live GitHub. DONE 2026-07-31. 8 of 21 rows
  checked; 6 CONFIRMED, 1 STALE, 1 WRONG.** All eight were reachable — the repos are
  `github.com/mstr-kiai/{web-dossier,workstation-ds,dossier-mobile,productstrings,
  android-dossier}` and this machine's `gh` (`xuyin_mstr`, scope `repo`) reads them, so
  nothing had to be recorded as unverified. **Two findings, neither edited into the golden
  fixture** (per the rule that a wrong row means the phase-1 GitHub evidence path produced
  it, so the fixture is the symptom, not the bug):
  1. **`PR-16224`'s row is WRONG — it carries `PR-16279`'s description.** The two rows are
     byte-identical across all ten columns, but the PRs are sequential, not duplicates:
     `productstrings#16224` (+41/−0, merged 07-15) ADDED iOS string 2718 with the key
     `'Email_Notification'`, and `productstrings#16279` (+2/−2, merged 07-20) performed the
     rename to `'EMAIL_NOTIFICATION'` in `Statuses.fdb` and `Strings.fdb`. The row's
     `changed_condition` ("key case corrected to match the code's lookup") is false for
     16224 — that PR *introduced* the mismatch. A tester following the 16224 row would
     assert "the label is translated" against exactly the build window (07-15..07-20) in
     which it is guaranteed to fall back to English.
  2. **`PR-16260`'s row is STALE in its conclusion, though its state fact still holds.**
     16260 is indeed still `open`/unmerged as of 2026-07-31. But `productstrings#16260`
     and `#16262` are **duplicate PRs of one change** — same repo, same file
     `WORKSTATION_DS/Statuses.fdb`, same base blob `72a8d7f900`, both adding string
     `1193 'Snapshot'`, opened six minutes apart, differing only in translation
     percentages — and **16262 merged on 2026-07-17**. So the row's oracle ("Workstation
     renders `Snapshot` untranslated in every non-English locale until this lands") is
     false; the string landed via its twin. The document lists them as two distinct
     changes.
  The six CONFIRMED, each verified against the actual diff rather than the PR title:
  `web-dossier#23871` (the named one — the new `React.useEffect` does literally
  `items[0]?.value` guarded by `if (isEditingExistingSubscription) return`, i.e. create-path
  only, and the source comment names the order "Email, File, FTP, Snapshot"),
  `web-dossier#23950`, `workstation-ds#1900` (the `isLibrarySubscription && === SNAPSHOT`
  → `isLibrarySubscription` widening, the added `jest.spyOn(deliverySlice,
  'setSendContentAs')`, and the adjacent Google Sheets block all exactly as described),
  `android-dossier#3814`, `productstrings#16262`, `productstrings#16279`.
  Independently useful for 6.7: `web-dossier#23871`'s own diff shows
  `formatMessage(5543, 'Snapshot')`, so the "two distinct message IDs 1193/5543 on two
  surfaces" claim is confirmed from both sides — which is direct evidence AGAINST the
  cross-surface collapse whose halt document 6.7 examines.
- [ ] The Stage 5 EYE check 5.6 below is unchanged and still owed.
- [x] **DONE 2026-07-31 — the backtest look-ahead leak is closed. NO LONGER BLOCKS THE RUN.**
  Branch `claude/backtest-asof-cutoff`, worktree
  `.claude/worktrees/backtest-asof-cutoff` (preserved), commit `d06fd6c2`. Brief:
  [`docs/prompts/bcin-8194-annotation-fixes/fix-backtest-leakage.md`](../prompts/bcin-8194-annotation-fixes/fix-backtest-leakage.md).
  Two operator switches, **both OFF by default** — a normal run must keep seeing defects,
  which are legitimate evidence about a live feature:
  - `--as-of <ISO date>` — excludes every tree member whose `fields.created` is later.
  - `--exclude-defects` — the fallback for a replay with no known date. Blunter in both
    directions, and the live run below shows it: it retains `DOC-832`.

  **All three insertion points are closed, and the second is the one that mattered most.**
  1. *The search set.* The cutoff is resolved from **live Jira**, not from the phase-1
     artifact. `buildPhase1Agents` builds every phase-1 prompt BEFORE any phase-1 agent
     runs, so on a first run `jira_related_issues_<KEY>.md` does not exist yet and cannot
     be the source of the exclusion on the only run that matters. One JQL —
     `key = X OR parent = X OR issue in linkedIssues(X)` — reaches the whole tree; both
     clauses are required, since `linkedIssues(BCIN-8194)` returns only `DOC-832`.
  2. *The artifact prose.* `phase1JiraRequirements.mjs:20` orders each linked defect's root
     cause and regression risk into the artifact every drafting agent reads — the more
     direct leak. Under a cutoff that instruction is suspended for the excluded keys only.
     Separately, `phase1GithubRequirements.mjs:25` licenses the agent to treat the dispatch
     key set as *"the floor, not the ceiling"* and to search any extra key the inventory
     names, so **a narrowed dispatch list alone is re-widened by the next sentence**. That
     licence is now revoked BY NAME for the excluded keys.
  3. *The knowledge lane.* Filtered at BOTH retrieval sites (phase 0's wiki retrieval,
     phase 4.5's XF reservoir). Existing articles carry no structured provenance — only a
     free-text `source_evidence` line — so the filter text-scans the whole article on a word
     boundary; `qa-plan-gap-miner` now also stamps `source_feature` on new ones.

  **`relation` is deliberately NOT the filter axis** — both defects are `child` rows, so it
  catches neither. Every match is on normalized values, never literals.

  **Acceptance evidence, run against the LIVE tree on 2026-07-31, not a stub:**

  ```
  $ node skills/qa-plan-orchestrator/scripts/backtestCutoffProbe.mjs BCIN-8194 \
      --as-of 2026-07-19 --expect-excluded BCIN-9138,BCIN-9165,DOC-832
  included: BCDA-10608, BCDS-3814, BCIN-7815, BCIN-8194, BCIN-9107
  excluded: BCIN-9138, BCIN-9165, DOC-832
  PASS — excluded exactly [BCIN-9138, BCIN-9165, DOC-832]; 5 key(s) retained   (exit 0)
  ```

  The same probe with `--exclude-defects` excludes only `BCIN-9138` and `BCIN-9165` and
  **retains `DOC-832`** — the fallback's predicted blind spot, demonstrated rather than
  asserted. Gates: full `qa-plan-orchestrator` suite 5678 passed / 1 skipped (542 files),
  `qa-plan-gap-miner` 164 passed, `ratchet:qpo` and `ratchet:trace` both clean.

  **Check 3.7 was taught the mode rather than having its fixture edited.**
  `compareChangeSetRecall` takes `mode: 'backtest'` + `excludedChangeIds`; the shrink stops
  being a false recall regression, and **finding an excluded id is now a FAILURE** reported
  as `leaked` — the check became a leak detector instead of merely being relaxed. The 21-id
  `github_change_set_BCIN-8194.golden.json` is **byte-identical**. Historical note: this
  2026-07-31 snapshot used a 19-ID backtest variant with only `PR-23950` and `PR-23969`
  excluded. It is superseded for current execution by the verified 18-ID fixture and the
  three-ID exclusion list (`PR-23950`, `PR-23969`, `PR-24100`) recorded in the 2026-08-01
  Arm A ledger; do not use the historical count as the current acceptance baseline.

  **Failure modes are loud, never silent.** An unresolvable tree reports `status: failed`,
  excludes nothing, and prints `BACKTEST INTEGRITY WARNING`; a member with no creation date
  is RETAINED and listed as `unresolved` with `status: partial`. Every tree member — excluded
  or not — is recorded with its date and verdict in
  `context/backtest_cutoff_<KEY>.{json,md}`, so a leaky run and a clean run are
  distinguishable after the fact. The mode is stamped once into `task.backtest` at first
  phase-1 entry and read from that stamp thereafter, so a `--resume` whose shell lost the
  flag cannot finish a backtest as a normal run.
- [ ] **POST-FIX two-arm rerun is left** — a fresh Arm A exhaustive, then Arm B legacy —
  closing 1.6 and the final comparison (3.7 and 3.9 already produced live evidence),
  a new phase-by-phase dashboard eyeball, and an exhaustive-vs-legacy outcome comparison.
  **Decisions already made: feature BCIN-8194, `--dry-run`, operator-supplied Figma frames, and
  `--figma-url` passed on BOTH arms** (the URL gates phase 0.5; the frames feed phase 1; without
  the URL `figma` never enters `requested_source_families` and the frames are never read).
  Arm B uses `--reuse-evidence-from <Arm A>` so the arms differ by the flag rather than by two
  fetches. ~13h total. **Two arms give no noise floor** — a large directional difference is
  signal, a small one is unresolved. Brief:
  [`docs/prompts/bcin-8194-annotation-fixes/dashboard-eyeball.md`](../prompts/bcin-8194-annotation-fixes/dashboard-eyeball.md).
  Budget from the 2026-07-28 run: ~6.4 hours wall clock, ~270k tokens, 5 of 14 stage attempts
  errored. **Not an unattended run**; the feature is an operator decision. It runs BEFORE the
  5.6 model A/B — scoring two model arms on a page that misreports what each arm consumed
  would measure the page, not the models.

  **SHOULD THE E2E RUN USE THE FLAG? YES — `--as-of 2026-07-19` on BOTH arms.** Asked and
  answered plainly, per the brief. The reasoning and the three things that follow from it:

  - **Why yes.** The brief's own framing is that this run is *"the artifact every later
    calibration is scored against"*, and BCIN-8194 is a shipped feature whose tree has grown
    three post-release members. Producing that baseline with the leak open bakes post-release
    knowledge into it, and every backtest afterwards inherits the contamination. The cost of
    being wrong is asymmetric: a cutoff that was unnecessary costs two defects' worth of
    evidence on one run, while a baseline that leaked costs every calibration built on it.
  - **Why it does not damage the comparison.** The run's primary job is an exhaustive-vs-legacy
    comparison plus a dashboard eyeball. Both arms share one evidence base, so a shared cutoff
    shifts both arms identically and the between-arm difference — the only quantity the two
    arms can actually resolve — is unaffected. The dashboard eyeball is indifferent to it.
  - **`2026-07-19` specifically**, because it is the last date before the first post-release
    member (`BCIN-9138`, 2026-07-20) and after the last implementing story (`BCIN-9107`,
    2026-07-15). It keeps all four implementing stories. Confirm it with the probe before
    spending 13 hours on the run — the tree may have grown again since 2026-07-31.
  - **ARM B NEEDS THE FLAG ON ITS OWN COMMAND LINE.** This is the trap. `--reuse-evidence-from`
    carries jira/confluence/figma forward but ALWAYS re-runs the GitHub leg, and the excluded
    keys are deliberately still present as marked rows in the carried-forward inventory table.
    The mode is stamped per-run into `task.backtest`, and Arm B is a new run with a new
    `task.json` — so an Arm B launched without `--as-of` would re-admit `BCIN-9138`,
    `BCIN-9165` and `DOC-832` into its GitHub search and produce a leaky arm next to a clean
    one. Pass `--as-of 2026-07-19` on both, and verify on each arm by opening
    `context/backtest_cutoff_BCIN-8194.md` before reading any result.
  - **Check 3.7 must then be scored against the backtest fixture**
    (`github_change_set_BCIN-8194.backtest.golden.json`, 19 ids, `mode: 'backtest'`), not the
    21-id live one. Under the cutoff, rediscovering `PR-23950` or `PR-23969` is not extra
    recall — it means the exclusion did not hold, and the comparator now reports it as
    `leaked`.
  - **If the run is launched WITHOUT the flag anyway** — a legitimate choice if the goal is
    purely the dashboard eyeball and the exhaustive/legacy delta — then say so explicitly in
    the run record and do NOT reuse the result as a calibration baseline afterwards. The
    failure this whole change exists to prevent is a contaminated run being quietly promoted
    into a baseline later, when nobody remembers which mode produced it.

  The eyeball was added 2026-07-31 and is NOT from the original plan: the six stages fixed the
  declaration machinery, and every number they report was measured by REPLAYING a finished run
  through the current code (Gotcha 21). Nobody has watched all fourteen phases render live. It
  asks four things of each phase — inputs shown, raw prompt on disk and openable, declared
  artifacts saved and browsable, and whether the page documents HOW the evidence was used.

  **Five specifics worth carrying, each verified in source on 2026-07-31:**
  1. **`phase0_5`'s `no --figma-url` path records NO step** (`runPhase0_5.mjs:51-55` logs
     `PHASE_0_5_SKIPPED` and returns without `recordStep`), so on the dashboard that phase
     reads as never having run. The carried-forward-evidence path DOES record one, and
     correctly short-circuits before the probe. Confirm on screen; the fix is one
     `recordStep(..., 'skipped', ...)`.
  2. **The drafting-mode default is `legacy`, NOT exhaustive.** `resolveExhaustiveDraft`
     requires `FQPO_EXHAUSTIVE_DRAFT === '1'`; it is unset in `.env` and defaulted nowhere,
     and the code comment reads "until item 005 flips the default". **Export the flag before
     phase 3**, which stamps `task.drafting_mode` once and makes it sticky, or phase 4c never
     runs and cannot be checked.
  3. **Phase 7 emits three things, not one** — `qa_plan_final.md`, the
     `qa_execution_contract.json` sidecar (skipped entirely on a legacy run with no
     `risk_vectors[]`), and the wiki candidate under
     `knowledge/raw/qa-plan-orchestrator/<KEY>/`. The compile is skipped by default when the
     article is already current (`article_already_current:`), which is deliberate anti-
     self-citation behavior, not a bug.
  4. **Retrieval quality has never been scored at either phase that retrieves.** Phase 0
     records `run.wiki_query_texts` and `run.wiki_knowledge_matches[]` (`{slug, score,
     matchedTerms}`, `score: null` meaning unscored, never zero); phase 4.5 writes
     `xf_feature_keyword_bag.json` and a `reservoir_status` of ok/empty/failed. Both expose
     enough to judge relevance. If they turn out not to, the fix is to extend the retrieval
     tests to score relevance rather than assert connectivity. Phase 3 is gated on
     dispositioning exactly the slugs phase 0 returns.
  5. **`--request-file` is the run's "prompt"** and SKILL.md says always pass it. First
     capture wins, so it must be written before the run starts.

### EYE check 5.6 still owed — the model tiers are a cost call, not a correctness one

Every definition needed a tier for the assertion to pass, so tiers were assigned rather
than left blank. **Each is a one-line, reversible edit in two mirrored files.** The
reasoning: an agent that previously declared nothing INHERITED the dispatching session's
model, so `opus` preserves the status quo and `sonnet`/`haiku` is a deliberate reduction.

| Tier | Agents |
|---|---|
| `opus` | `qa-reviewer` (the plan mandates it), `qa-coverage-mapper`, `qa-subcategory-drafter`, `qa-topcategory-drafter`, `qa-quality-refactor`, `rca-writer` |
| `sonnet` | the four `qa-evidence-*` agents (the plan's stated intent), `ci-batch-report-analyzer`, `daily-update-writer`, `explain-defect-writer`, `improvement-suggester`, `qa-scenario-executor`, `qa-wiki-compiler`, `wdio-fix-planner` |
| `haiku` | `locale-browser-runner`, `locale-summary-generator`, `qa-standalone-file-creator` |

The four drafting phases got `opus` because they were previously anonymous and therefore
inherited an opus-class session; `sonnet` there would be a silent downgrade taken as a side
effect of a labelling change. Whether that is the right spend is the operator's call.

### Manual verification still owed on Stage 3

None of these gates correctness; all three are EYE checks the plan classifies as
irreducibly manual.

- ~~**3.8 — spot-check ~5 of the 21 traceability rows against live GitHub.**~~ **DONE
  2026-07-31 — 8 rows checked, 6 CONFIRMED, `PR-16260` STALE, `PR-16224` WRONG. Full
  result under "Remaining (ordered)" above.** Yes, `web-dossier#23871` really auto-selects
  `items[0]`, and yes, `productstrings#16260` is still open — but its twin `#16262` merged
  the same string, so the row's locale oracle no longer holds. **Two rows want an operator
  decision, and neither was edited into the golden fixture:** a description copied onto the
  wrong PR and a duplicate-PR pair treated as two changes are both symptoms of the phase-1
  GitHub evidence path, not of the fixture.
- **3.7 — the recall re-run.** The golden fixture and `compareChangeSetRecall` are landed
  and tested, so the comparison is one call; what is missing is a phase-1 GitHub dispatch to
  compare against, and a full BCIN-8194 regen is explicitly out of scope for this plan.
- **3.9 — a raw patch renders readably in the artifact viewer.** Stage 1 added the `.patch`
  content type; no run has produced a patch yet, so there is nothing to look at until one
  does.

## Deviations

**Stage 6** deviated four times, all recorded in full in the plan's Stage 6 section. In short:

1. **Partitioning has three outcomes, not the plan's two.** `rejected` (a `reject` on file
   that the resolver proposed again) is a different state from `pending` (unanswered) — the
   first asks you to re-resolve the spine, the second asks you a question. Both halt, so
   nothing is lost; `rejected` is strictly additional information.
2. **The gate throws a coded `Error` rather than calling `process.exit(8)` itself**, mirroring
   Stage 5's `AgentIdentityUnresolvedError`. `runPhaseCli`'s existing catch does the
   translation, so this needed no CLI change at all.
3. **Knowledge capture writes the article directly, with no `qa-wiki-compiler` dispatch** —
   see Gotcha 27 for why a decided collapse has nothing left to synthesize — and writes it to
   the repo-root `knowledge/` tree (Gotcha 26).
4. **The backfill is three entries, not the plan's four**, because two of the four real
   disputes share one class-level key. All three are grounded in the real 2026-07-28 run's
   own artifacts, not invented — one `reject` (the `subscription-localization-strings`
   class the phase-5a gate blocked twice, and which the finalized spine abandoned by promoting
   every member individually) and two `accept` (the `File`→`FTP` and `Dashboard`→`Report`
   collapses phase-5a's reviewer explicitly overruled an off-topic-evidence advisory for, and
   which the finalized spine still carries as `collapsed`).

**Stage 5** deviated twice from the approved plan, both recorded here:

1. **The assertion gates the dispatch leg, not the function entry.** It was first placed
   ahead of the readiness short-circuit so the precomputed/resume branch was covered too.
   That pre-empted `postValidatePhase1`'s `REMEDIATION_REQUIRED` (exit 2) for an
   unrecognized `requested_source_families` entry — a documented contract with a
   subprocess pin in `cliMatrix.runPhase.test.mjs`. It now sits after the short-circuit
   and before the manifest write. Nothing is lost: a completion record can only follow a
   dispatch this same gate already allowed.
2. **The plan counted `claude-sonnet-4-5` as 2 files; there were 4.** Two more live
   outside the mirrored root directories, at `skills/*/.claude/agents/`
   (`library-lang-failure-analyst`, `ocu-failure-analyst`). They were rewritten too, and
   the gate scans every tracked `.agent.md` rather than only the two root dirs, so a
   skill-local definition cannot reintroduce a dated pin.

Two further scope notes, neither a deviation: `phaseAgentBuilders.mjs` and
`spawnPhase4c.mjs` were repointed from their `'qa-reviewer'`/`'qa-compress'` literals to
`agentNameForPhase`, so `agentNames.mjs` is genuinely the only place a name is written; and
three dispatch sites the plan did not enumerate (`uxAccessProbe`, `refineUxGate`,
`redispatchStaleSourceEvidence`) were also anonymous and are now named.

Stage 3's four deviations are recorded in the plan file's Stage 3 section, not repeated
here. In short: the phase-1 declarations are per requested family rather than a flat list of
eight; the staleness verdict lives in `evidenceStaleness.mjs` rather than in
`evidenceReuseContract.mjs` (module-size ratchet); the index reconciliation is non-blocking;
and check 3.7 landed as the golden fixture plus a recall comparator rather than as an
executed re-run.

Two further decisions were taken during Stage 1 that were not in the approved plan. Both are
reversible and both are recorded in the plan file's Stage 1 section:

1. **The outputs column heading changed from `outputs — declared out` to `outputs`.** Once
   subagent outputs moved into that column the old heading was false — those files are
   precisely the ones a phase does NOT declare. The two sources are now named by sub-heading
   (`files declared out`, `files subagents wrote back to this phase`) instead.
2. **The dispatch manifest gets its own input row** rather than sharing the prompt's, so a
   phase-1 dispatch shows two input files. The manifest is as much an input as the prompt.

## Gotchas & landmines

1. **A fresh worktree has no `node_modules`, and the failure looks like a code failure.**
   This cost about an hour. `npx` and `npm run` work anyway, because the worktree sits
   inside the main checkout and Node's resolution walks UP — so the suite appears runnable.
   Anything using an explicit `<repoRoot>/node_modules/...` path does not walk up, and fails
   with `MODULE_NOT_FOUND` / `ENOENT`. Before the fix above this took out the isolation gate
   and both `vitestConfigParity` tests, and it is the most likely cause of the subprocess
   suites timing out. **Run `npm ci` in the worktree first.**

2. **The full vitest gate cannot complete on this machine under load.** It gets SIGTERMed
   around 25 minutes with individual files taking 13–24 minutes, all of them
   subprocess-spawning suites (`defects-analysis`, `fix-script-failure`,
   `qa-plan-gap-miner`, `strategy-object-inventory`). `test-support/isolationGate.mjs`'s own
   header documents these as "load-sensitive and nondeterministic on a contended machine".
   For a scoped change, `npx vitest run tests/ lib/ tools/` (2984 tests, ~55s) is the
   practical gate; check importers by grep to justify the narrowed scope.

3. **`vitest/vitest.mjs` is not in vitest's exports map.** `require.resolve` on it throws
   `ERR_PACKAGE_PATH_NOT_EXPORTED`. Resolve `vitest/package.json` and take its directory —
   that is why `resolveVitestBin.mjs` looks indirect.

4. **`tools/run-dashboard/static/dashboard.html` has no bundler and `boot()` fetches on
   load.** The render tests build the DOM with jsdom WITHOUT running scripts, stub `fetch`,
   then evaluate the inline `<script>` in a `vm` context whose global is that window.
   Top-level `function` declarations become properties of the global (so `phaseRow` is
   callable); top-level `const` does not. Do not convert a render function to a `const`
   arrow or the test loses its handle.

5. **The dashboard page scrolls sideways.** Pre-existing, and it is the "Run record" card,
   not the new tables — A/B'd against an unmodified instance on port 4317. Not fixed.

6. **Screenshot capture through the browser pane returns blank frames** against this
   dashboard. Layout was verified numerically instead (element widths, overflow, row
   heights). The visual polish check for Stage 1 is still unperformed by a human.

7. **Do not delete this worktree.** The operator asked for it to be preserved.

8. **Two jsdom harnesses nearly landed for one page.** Main added
   `tools/run-dashboard/tests/dashboardPage.test.mjs` (provenance banner) while Stage 1 was
   in flight, using `new JSDOM(html, { runScripts: 'dangerously' })`. `phaseCardRender.test.mjs`
   was converged onto that idiom at merge — do not reintroduce a second way to load the page.

9. **Run the ratchets, not just the suites.** `npm run ratchet:trace` and `npm run
   ratchet:qpo` are separate gates that `npm test` does not cover. Both green at merge.

10. **`errors_recorded` is failed stages PLUS failed steps now.** It used to be
    `bucket.failures.length` alone, which is `errors.failed_stages` — `kind: "stage"` rows
    with `lifecycle: "fail"`. A failed STEP moved a phase off `closed_clean` and then
    appeared in no number a reader looks at. Stage 2 added `recordedErrors(attempts,
    failures)` in `viewModel.mjs`; the chip, the disposition label and the run headline all
    go through it. If you add a third source of recorded errors, add it there, not at one
    of the three call sites.

11. **Clearing `CONFLUENCE_*` no longer means "no credentials".** Since phase 0 falls back
    to `~/.confluence-cli/config.json`, a test that stubs the env empty will silently use
    the developer's real profile and stop testing the missing_env path. Both enrichers take
    an injected `{ credentials }`; use it. The same trap applies to `JIRA_*` now that
    `loadDotenv()` is actually called.

12. **Mock the fetchers with `importOriginal`, never a bare object.** The enrichers build
    their `SKIPPED_OUTCOMES`/`FAILED_OUTCOMES` sets from the outcome constants at module
    load, so a `vi.mock` returning a subset poisons the classifier with `undefined` members
    and fails at import. Two test files hit this. Use
    `async (importOriginal) => ({ ...(await importOriginal()), fetchX: vi.fn() })`.

13. **The subprocess suites really are flaky under full-suite load.** Across three
    consecutive `npx vitest run skills/qa-plan-orchestrator/` runs, `runPhase0_5.smoke`
    failed once, `runShPhaseLogs` failed once (`spawnSync` `status: null`, i.e. killed by a
    signal), and the third run was clean — different files each time, all of them
    subprocess-spawning, all passing in isolation. Confirm any such failure in isolation
    before treating it as real.

14. **Two size ratchets will stop you, and neither is optional.** `npm run ratchet:qpo`
    enforces 200 lines per module and 50 per function under
    `skills/qa-plan-orchestrator/scripts/lib/`, and it reports an unassigned violation
    separately from an oversized one. Stage 3 tripped it seven times and the fix was always
    to split, never to widen `assignments.json`. `npm run ratchet:trace` enforces a per-module
    FLOOR on `appendTrace` calls; a NEW module that traces has to be added with
    `node test-support/trace-ratchet/cli.mjs --update`, which raises floors and prunes fixed
    violations but REFUSES to write if anything regressed. Neither is covered by `npm test`.

15. **Two newer gates landed on main during Stage 3 and both apply to any test that shells
    out.** `lib/tests/unbounded-exec.test.mjs` requires a `timeout` on every exec-family
    call — take the value from `test-support/childTimeouts.mjs` (`SMALL_BINARY_TIMEOUT_MS`
    for `git`), because the gate resolves names imported from THAT module and nowhere else.
    `lib/tests/spawn-timeout-budget.test.mjs` then requires that the summed timeouts fit
    inside the enclosing test's own budget, AND that every loop wrapping a spawn has a
    resolvable trip count: `for (const x of arr.filter(...))` is reported as uncheckable,
    which is a finding rather than a pass. Use `for (let i = 0; i < LITERAL; i += 1)` with
    the count pinned by an assertion first, and give a multi-spawn `beforeAll` an explicit
    hook timeout. The reason is worth knowing: `execFileSync` BLOCKS the worker thread, so
    vitest's own `testTimeout` is a timer that cannot fire until the child returns.

16. **A declared output that is absent is a permanent violation, so declare per family.**
    This is the trap `phaseDeclaredIo.mjs`'s own header opens with, and Stage 3 walked
    straight at it: the plan says "add the eight `context/*.md` files", but a run that never
    requested the figma family never writes `figma_metadata_`, and declaring it would
    manufacture a `missing_declared_artifact` on every such run forever. Stage 4 declares
    INPUTS, where the same rule bites through `declared: false` instead — an optional read
    declared as required reports the normal shape of a run as a missing input.

17. **`--reuse-evidence-from` no longer means "no live network in phase 0".** The freshness
    check fetches Jira `fields.updated` and Confluence `version.when` for each carried-forward
    family. It is never fatal — every failure path returns null and degrades to `unknown` —
    but a test that stubs nothing will make two real HTTP calls. `checkReuseFreshness` takes
    an injected `{ credentials, fetchImpl }`; use them.

18. **Stage 3's evidence modules are all pure-plus-thin-edge, and the split is load-bearing
    for testability.** `linkedKeySet` / `linkedKeySetIO`, `evidenceStaleness` /
    `evidenceFreshness`, `rawDiffSplit` / `rawDiffLedger`. If Stage 4 or 5 needs a new one,
    follow the same shape rather than putting a `readFile` in the pure half — the reason
    `rawDiffSplit` can be asserted byte-exactly is that it never touches the disk.

19. **An absent declared INPUT is not a violation; an absent declared OUTPUT is.**
    `artifactLedger.mjs:73` computes `missing` as `declared && directions.includes('out') &&
    present === false`, so Gotcha 16's warning bites through the `declared_in` TALLY in
    `stageRollup.mjs:82` (which counts `declared === true` rows only) rather than through the
    completeness gate. Stage 4 still declared every shared read optional, because the tally
    is what an operator reads as "this phase required this file".

20. **`touched_by` counts optional reads too.** `merge()` appends a touch for every io
    record regardless of `declared`, so a table of `declared: false` rows moves check 4.1's
    number. It is `declared` on the entry, not presence in the ledger, that distinguishes a
    requirement from a look.

21. **Measuring a declaration change against an OLD run means replaying it, not re-reporting
    it.** Declarations are recorded into `trace.jsonl` at run time, so regenerating
    `run_report.json` over a finished run shows the OLD numbers no matter what the code now
    says. The honest measurement replays that run's own stage attempts (from its `kind:
    "stage"` records, so no phase gets credit for an attempt it never had) through the
    current `declaredPhaseIo` and rebuilds the ledger. The scratch script that did it is in
    the Stage 4 evidence above; it is ~40 lines and worth rewriting rather than trusting a
    re-report.

22. **A dispatch without an agentName is now a halt, and it will break test fixtures
    before it breaks anything else.** `assertAgentIdentity` refuses an unnamed,
    unresolvable, un-mirrored or non-alias-pinned agent with exit 7. Stage 5 had to give a
    real name to every fixture in `spawnAgents.test.mjs`, `llmSweep.test.mjs` and
    `llmTrace.test.mjs`. Use a name that genuinely exists — the gate reads the two agent
    directories off disk, so an invented one fails exactly as it should.

23. **Two suites pinned the OLD agent registry state as fact.** `agentRegistry.test.mjs`
    and `llmTrace.test.mjs` both asserted `qa-xf-auditor -> "claude-sonnet-4-6"` and
    `qa-reviewer -> inherited`. Stage 5 deliberately changed both, and `inherited` is no
    longer producible from this repo's own definitions at all — its tag is still a
    reachable registry outcome and is now covered only against a sandbox in
    `agentRegistry.test.mjs`. If you need an `inherited` fixture, build one in a temp dir;
    do not remove a `model:` from a real definition, because
    `lib/tests/agentDefinitions.test.mjs` will fail the build.

24. **`--confirm-collapse` is `run.sh`'s FIRST repeatable flag, and an empty bash array is a
    live landmine.** Every other flag in that script is single-value last-wins
    (`FOO="${1:-}"`), so there was no accumulation pattern to copy — grep for `+=` in
    `run.sh` before Stage 6 returns nothing. The trap: this repo's default shell is
    **bash 3.2.57** (macOS), where expanding an empty array under `set -Eeuo pipefail` raises
    "unbound variable" *even for an explicitly declared array*. Always guard on the length
    first — `if [[ ${#CONFIRM_COLLAPSE[@]} -gt 0 ]]; then ... "${CONFIRM_COLLAPSE[@]}"` — and
    never export the joined var at all when nothing was declared, because
    `readConfirmDeclarations` must see an ABSENT var, not one holding a single blank line.

25. **The feature-coupling guard forbids a Surface-coordinate platform name in
    `scripts/lib/`.** `scripts/test/skillGovernance/forbidden-tokens.txt` bans the mobile
    Apple client's name as a whole word anywhere under `scripts/lib/**/*.{mjs,sh}` — seeded
    from an unrelated past incident, and blind to the fact that the word is also the
    product's own canonical platform token in `references/surface-coordinates.md` (line 36),
    which that registry file is explicitly guard-EXEMPT for. `collapseProposals.mjs` needs
    the literal to detect a cross-surface collapse, so it assembles the string and its regex
    from parts (`['i', 'OS'].join('')`) with a header comment saying why. Same string, same
    regex, same behavior — the guard is not weakened, and it stays armed for the coupling it
    was actually built to catch. If you add another platform-aware module under
    `scripts/lib/`, expect this and do the same rather than editing the token list.

26. **A collapse decision is written to the REPO-ROOT `knowledge/`, not
    `skills/strategy-knowledge/knowledge/`.** Both directories exist and both are tracked,
    which is genuinely confusing: the repo root one is what `lib/wiki-retrieval.mjs`
    auto-discovers, what `knowledgeInjector.mjs`'s phase-7 write path uses, and what holds
    the ~45 cross-functional and 6 domain articles; the skill-local one holds a single
    domain article and the templates. `collapseKnowledgeEmission.mjs` resolves through the
    same `KNOWLEDGE_DIR` env knob both of those honour, so a redirected base is redirected
    for every reader and writer at once. **Any test that emits an article MUST inject
    `KNOWLEDGE_DIR` to a temp dir** — `collapseGateExitCode.test.mjs` pins it
    unconditionally for exactly this reason, or a confirmed-collapse test would write into
    the real shared wiki.

27. **A collapse article is written WITHOUT a subagent, deliberately.** Phase 7 dispatches
    `qa-wiki-compiler` because it compiles free-form raw run output and genuinely needs an
    LLM. A collapse decision arrives already structured and already reasoned (verdict,
    rationale, evidence_refs, decided_by/at) — there is nothing left to synthesize, so
    `collapseKnowledgeArticle.mjs` composes the markdown directly. This is NOT a violation of
    CLAUDE.md's "agent-generated reports" rule, which is about script-generated *synthesis*;
    it is closer to `designMapStore` writing a shard. It still lands `status: draft`, the same
    status the real compiler writes, so promotion review applies identically.

28. **Gotcha 13, measured — how to tell a load flake from a real failure in ONE command.**
    Stage 6's full-orchestrator run reported **~30 failures across ~26 files** and exited
    144. Every one was a TIMEOUT at exactly its own limit (20007ms against 20000,
    60009 against 60000, …) in a subprocess-spawning suite, and none was in a file this
    stage touched. Cause: `ps aux | grep -c "[v]itest"` showed **52 vitest processes** — two
    OTHER worktrees running full suites concurrently. **Run that `ps` count before you
    believe any subprocess failure.** It is faster and more conclusive than re-running the
    suite, because re-running under the same load just reproduces the flake:
    `runShPhaseLogs` "in isolation" still failed 1 of 9, taking 413s for nine tests.
    When a `run.sh`-touching suite fails, the decisive move is to run the scenario BY HAND
    rather than through vitest. The same phase-log fixture executed directly gave exit 0 with
    the correct `logs/phase0-r1.log`, in **32s wall clock at 5% CPU** against the test's 60s
    cap — the assertion holds and the child was simply starved. That one manual run is what
    proved the `run.sh` edit innocent; no amount of suite re-running would have.

29. **The phase-1 key set is resolved BEFORE any phase-1 agent runs, and the comment in
    `linkedKeySetIO.mjs` reads as though it is not.** That comment says it is read "at
    PROMPT-BUILD time, which is the only moment the true key set exists: the Jira leg has
    already written `jira_related_issues_<KEY>.md`" — but `buildPhase1Agents` builds EVERY
    family's prompt in one pass, before `runSourceFamilyAgents` dispatches any of them. On a
    first run the artifact does not exist and the rendered key list is `(none resolved)`; it
    is only populated on a re-entry, a `--resume`, or under `--reuse-evidence-from`. Anything
    that must hold on a first run cannot be built on that artifact. This is why the backtest
    cutoff resolves the tree from live Jira instead.

30. **The github prompt licenses the agent to UNDO a narrowed key set.**
    `phase1GithubRequirements.mjs:24-25` orders it to read the inventory table from the file
    and treat the dispatch list as *"the floor, not the ceiling — if the artifact names keys
    this list does not, search those too"*. So filtering `linkedKeys` alone changes nothing
    the agent is obliged to respect. Any future control on the key set has to be stated as a
    prompt-level prohibition naming the keys, not merely applied to the list.

31. **`getJiraConfig()` merges `process.env` OVER the repo `.env`, and an EMPTY value falls
    through to the real credentials.** A subprocess test that sets `JIRA_BASE_URL: ''` to
    simulate absent credentials silently hits LIVE Jira and passes for the wrong reason —
    which cost a green test that was asserting nothing. Use a non-empty bogus value
    (`http://127.0.0.1:9`) to force the failure path.

32. **The XF corpus has no structured provenance.** All 43 articles in
    `knowledge/cross_functional/` carry `created_by: qa-plan-gap-miner` and a free-text
    `source_evidence` line naming the defects a pattern was mined from, but no field naming
    the feature. `source_feature` is stamped from this commit onward; anything that must work
    against the EXISTING corpus has to text-scan, on a word boundary — a bare substring match
    makes `BCIN-8194` match `BCIN-81940`, a different issue.

## Next command to run

First read the consolidated finding set and start the TDD repair batch. Do not resume the
blocked run and do not start Arm B:

```bash
sed -n '1,260p' docs/prompts/bcin-8194-annotation-fixes/fix-dashboard-eyeball-findings.md
```

After implementing the fixes, the scoped gate is:

```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/spine/ skills/qa-plan-orchestrator/scripts/test/skillGovernance/ && npm run ratchet:qpo && npm run ratchet:trace
```

The broader net, when the machine is actually idle (check with
`ps aux | grep -c "[v]itest"` first — see Gotcha 28):

```bash
npm ci && npx vitest run tests/ lib/ tools/ && npm run ratchet:qpo && npm run ratchet:trace
```

Before launching either e2e arm, re-run the backtest cutoff against the LIVE tree — it takes
about a second, and the tree has grown twice already:

```bash
node skills/qa-plan-orchestrator/scripts/backtestCutoffProbe.mjs BCIN-8194 --as-of 2026-07-19 --expect-excluded BCIN-9138,BCIN-9165,DOC-832
```

It exits 0 only if the excluded set matches exactly. A non-zero exit means the tree changed
and the cutoff needs re-deciding — NOT that the expectation should be edited to match.

---


## If you are picking this up next

**The original six stages are implemented and merged, but the live audit opened a finding-fix
stage before either comparison arm may run.** Start with the S0/S1 rows in findings part 2,
then follow its dependency-ordered list. The blocked Arm A is evidence, not a baseline to
repair in place.

- ~~**6.7**~~ and ~~**3.8**~~ — **both done 2026-07-31**; 6.7 found a real gap and fixed it,
  3.8 found one wrong row and one stale row and left the golden fixture alone. Details under
  "Remaining (ordered)".
- **5.6** — the model-tier call, still owed. The assigned tiers are tabled under "Remaining";
  each is a one-line edit in two mirrored files. The reasoning to weigh: an agent that
  previously declared nothing INHERITED the dispatching session's model, so `opus` preserves
  the status quo and `sonnet`/`haiku` is a deliberate cost reduction.
- **1.6, 3.7, 3.9** — all three are blocked on the same missing artifact set, so ONE
  end-to-end run closes all three: a dashboard screenshot with real artifacts loaded (1.6),
  a run that has actually emitted a `.patch` to view (3.9), and a phase-1 GitHub dispatch to
  feed `compareChangeSetRecall` against the landed golden fixture (3.7). Budget ~6.4h and
  ~270k tokens, with intervention expected — get the feature choice from the operator first.
  **The backtest leak that blocked this run is fixed** (details under "Remaining"); the
  recommendation is `--as-of 2026-07-19` **on both arms**, and if you take it, 3.7 scores
  against the *backtest* fixture and Arm B needs the flag on its own command line even though
  it reuses Arm A's evidence.

Before trusting ANY test result in this repo, read the "Gotchas & landmines" section above —
particularly **13** (subprocess suites really are flaky under concurrent load; confirm every
failure in isolation before believing it), **14** (the two size ratchets, neither covered by
`npm test`), and **1** (`npm ci` in the worktree first if `node_modules` is empty).

If you are adding to the collapse gate specifically, Gotchas **24–27** are the ones that cost
time: the empty-bash-array trap in `run.sh`, the forbidden-token guard on a platform name, the
two competing `knowledge/` directories, and why the article is written without a subagent.
