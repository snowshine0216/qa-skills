# qa-browser-test — Parallel + Exploratory Execution

**Status:** Design — Revision 4 (phased: Phase 1 = parallel core + error channel; Phase 2 = invariant oracle + persistence)
**Date:** 2026-06-10
**Driver:** BCED-4819 — qa-browser-test marked 63/72 PASS while human testing filed 6 open **High** defects the run never surfaced.

---

## 0. Revision history

- **R1–R3** — see git history. R3 introduced per-lane sessions (no copies), round-robin (no conflict
  graph), ephemeral scratch saves, content-key oracle.
- **R4 (this doc)** — folds the fourth-review findings (all verified in code) and **phases the work**:
  - **Phasing:** **Phase 1** ships the high-confidence core — per-lane parallel sessions + C3 error
    channel + simple C2 probes (undo/residual/config) — catching 4–5 of the 6 High. **Phase 2**
    adds the harder, code-coupled parts — the C1 invariant oracle and in-place persistence — after
    Phase 1 validates against BCED-4819.
  - **Actor-fence primitive:** `playwright-cli -s=<lane> kill` **does not exist**; use `-s=<lane>
    close` + a `list` assert that the session is gone; `kill-all` forbidden under parallel.
  - **Single-writer enforced by a lock** (`flock` on `<runDir>/.commit.lock`), not orchestrator
    discipline — there is no lock primitive in the tree today.
  - **`finding_id` re-key keeps `captured_at` as the chronological sort key** (the consolidator sorts
    article snippets by it); `finding_id` is identity only; the flip touches `findingSchema`,
    `consolidator` (return contract + sort tiebreak), `markSynced`/`markPromoted`, `buildSyncReport`,
    **and `sessionRunner.finalizeRun`** in lockstep + a back-fill for old data. Avoid the name clash
    with QPO's existing `AF-*` finding_id.
  - **Concurrent *mutating* editors is unproven** (the 4-lane anecdote was no-save readers; SKILL.md:324
    disclaims it) → the lane preflight must attempt **2 concurrent scratch Save-As** and gate the
    persistence probe on it.
  - **Persistence probe (P2):** scratch Save-As ≠ in-place save (the reservoir's own
    `xf_post_save_dirty_flag_clearing…md:22` says so) and Save-As **displaces the editor onto the
    copy** → create scratch via Save-As, then **direct-Save the scratch** to exercise the dirty-flag
    path, then delete + **reload canonical `/edit`**.
  - **Content-key oracle (P2):** `operation_class`/`object_trait` exist on neither side and
    `object_trait` is a **runtime** fact → **two-stage**: bind by `operation_class` (added to the QPO
    article/projection/auditor + derived from the matrix), then gate the assertion on a
    **runtime-observed** predicate (e.g. `co_copied`) the executor computes.
  - **`inv_id` minted from stable inputs** — `hash(pattern_id + invariant_index)` over the **article**
    frontmatter, not the auditor's per-run filled text (else the defect fingerprint drifts).
  - **Keep the prerequisite-capability gate** under round-robin (`subObjectV1.mjs:162-167`); only the
    chapter-asc *ordering* is dropped. Path corrections in §9.

---

## 1. Problem

qa-browser-test on copy/move-group (BCED-4819): 63 PASS, 1 FAIL, 8 BLOCKED. The BLOCKED set was
mostly correct affordance gaps. The failure is the **63 PASS hiding 6 open High defects**
(`output/defects-analysis/BCED-4819/BCED-4819_REPORT_FINAL.md`): 5979 (JS crash on copy-with-filter),
5986 (server error copy-to-existing-chapter), 5982 (push-behavior change + config unusable), 5983
(element-filter target lost in panel stack), 5987 (undo-after-move destroys group), 5989 (residual
empty frame). Plus 5 Low (5981, 5984, 5985, 5988, 5991).

## 2. Root cause

The skill **confirms a script** instead of **falsifying a feature**: **C1** wrong/thin oracle
(invariants stripped before execution; `relocation.md` codifies the defect as correct; status passed
through verbatim, `progressReconciler.mjs:64-83`); **C2** no exploration latitude (known-gaps
"confirm and STOP", `knownProductGaps.mjs:74-90`); **C3** no error channel (tools `Read,Bash,Write`;
`strategy-test/SKILL.md:231` forbids network reads); **C4** findings can't carry a defect
(`findingSchema.mjs` strips unknown fields, no severity). Generalizable asset:
`knowledge/cross_functional/` + `qa-xf-auditor`, wired into the planner but not into execution.

---

## 3. Goals, non-goals, phasing

**Goal:** up to 5 concurrent browsers (race-free, fenced recovery) + execution that converges to
human findings via an error channel, bounded adversarial probes, and (Phase 2) vetted invariants;
first-class report-only product defects; measured by trace-replay + live-golden + holdout.

**Non-goals:** no hardcoding the 11 defects into product code (only eval fixtures); no auto-filing by
default; no execution→reservoir auto-ingestion until precision is measured.

**Phase 1 — high-confidence core (this milestone).** Per-lane parallel sessions; fenced recovery;
single-writer commit; per-scenario artifact ownership; **C3** error channel; **simple C2 probes**
(undo/redo, residual sweep, config-dialog survival); product-defect pipeline (report-only). Catches
**5979, 5986, 5987, 5989** (+ the config half of 5982). No invariant oracle, no in-place persistence.

**Phase 2 — oracle + persistence (after Phase 1 validates).** **C1** invariant verification with the
two-stage content-key binding (+ QPO `operation_class` + minted `inv_id`); the in-place persistence
probe (scratch Save-As → direct-Save). Adds **5983, 5981, 5982 (push), 5985, 5991** + the dirty-flag
class.

**Reversals (cumulative):** no per-lane *copies* (R1); QPO audited-invariant carry is a prerequisite
for C1 (R2, now Phase 2); per-lane *sessions* + scratch saves → full isolation → no conflict graph
(R3).

---

## 4. Principles
1. Retrieved patterns are inputs to QPO's audit, never the oracle directly (P2).
2. **Isolation by construction:** per-lane browsers + scratch saves → no shared mutable state → no
   conflict graph.
3. Host agent dispatches; semaphore only caps fan-out.
4. Error-channel output is **evidence**, promoted to a defect only after dedup + allowlist +
   correlation; transients retained as intermittent candidates.
5. Product defects live in their own validated artifact, owned per-scenario, merged by the
   lock-guarded single writer.
6. Report-only default; side-effecting outputs flag- and precision-gated.
7. No coverage claim without trace-replay + live-golden + holdout.
8. Recovery is fenced and actor-aware: **`close` + verify-gone** the lane session before redispatch;
   fence results by generation; canonical artifacts immutable until the locked committer promotes.
9. **Single-writer bookkeeping is enforced by an OS lock**, not orchestrator discipline.
10. The CLI error channel is read via a version-aware capability adapter using a **timestamp
    watermark** (no console/network `--clear` exists); CLI version recorded.
11. (P2) Invariants are post-reconciliation APPLIED-only, bound **two-stage**: bind by
    `operation_class`, gate the assertion on a runtime-observed predicate.

---

## 5. Architecture (Phase 1 solid; Phase 2 dashed)

```
  Stage 5.5 lane preflight: open N per-lane sessions on the ONE dashboard /edit;
                            verify N concurrent editors + 2 concurrent scratch Save-As accepted
                                        │
  Stage 6 executor (scenario on lane w_k, attempt <gen>, own browser, no canonical save):
     literal steps
       ├─ C3 error channel: watermark → act → read console-errors + network-failures (P1)
       ├─ C2 probes: undo/redo, residual sweep, config-dialog survival (P1)
       └┄ C1 invariant verify (two-stage content-key) ┄ in-place persistence (scratch+direct-save) (P2)
                                        │
            scenarios/<id>/attempts/<gen>/{result,findings,product_defects,screenshots}  (staging)
                                        │
  Orchestrator (flock single-writer): fenced promote → scenarios/<id>/result.json ; merge ; reconcile
                                        │
  Stage 8 report (defects report-only; defect-report dedup ONLY here)   Stage 9 issues (flag+precision)
```

---

## 6. Component designs

### 6.1 Per-lane sessions + round-robin + preflight  [P1]
N browsers `qa-<run>-w1..wN` (default 4, cap 5), pre-authed once at **Stage 5.5 lane preflight**
which opens each on the one canonical `/edit` and **verifies (a) N concurrent edit sessions and (b)
2 concurrent scratch Save-As both materialize without a source edit-lock error**. On failure → fall
back to fewer lanes / serial (reported); if (b) fails, the Phase-2 persistence probe is disabled.
Because no-save edits stay in each browser's memory and saves are scratch (§6.8), no two lanes share
mutable state — the scheduler is **round-robin** (≤N concurrent;
`skills/ci-batch-report/scripts/sliding-semaphore.mjs` caps fan-out). The R2 scope sidecar/conflict
rule are deleted. **Keep the prerequisite-capability gate** (`subObjectV1.mjs:162-167` — blocks a
scenario whose layout needs an unverified recipe) as a dispatch filter; only the chapter-asc
*ordering* (`:157-161`) is dropped. The §13 5-lane==1-lane equivalence test is the safety gate.
A `persists` flag (derived from a scenario's Save step) only targets the Phase-2 persistence probe.

### 6.2 Fenced recovery  [P1]
Each (re)dispatch increments a `generation`; the subagent writes only to
`scenarios/<id>/attempts/<gen>/`. **Liveness is orchestrator-observed** (dispatch wall-time +
`runSubagent` return/timeout) — no subagent heartbeat. On timeout the orchestrator runs
`playwright-cli -s=<lane> close` **then `playwright-cli list` to assert the session is gone**
(`kill` does not exist; `kill-all` is forbidden — it would nuke sibling lanes), allocates a fresh
lane session name, increments `generation`, and redispatches. **Fenced promote:** only the
current-generation attempt is promoted to canonical `scenarios/<id>/result.json`. No scenario
persists to the canonical object, so redispatch can't corrupt shared state; orphan scratch objects
are GC'd by prefix (§8).

### 6.3 Single-writer commit + per-scenario ownership  [P1]
**Lock-enforced single writer.** `commitUnit` acquires `flock` on `<runDir>/.commit.lock` around the
whole commit (append `scenario_end`, `reconcileFromDisk`, `aggregateRunUsage`, screenshot handling,
findings/defects merge); `mark-scenario-dispatched`'s `events.jsonl` append takes the same lock.
`task.json`/`run.json` writes become atomic. The repo-root stray-screenshot sweep is disabled under
parallel (`screenshotAuditor.mjs:130-132` self-documents misattribution); each lane pins
`QA_BROWSER_SCREENSHOT_DIR` to its attempt dir.
**Per-scenario findings/defects + identity.** Each scenario writes its own staging
`findings.jsonl`/`product_defects.jsonl`; `captureFinding`/`capture-finding` route per-unit (today
`sessionRunner.mjs:132` appends to a shared file and `findingSchema.mjs:26-35` strips unknown fields
— both change). The committer assigns a unique **`finding_id = <unit_id>:<gen>:<seq>`** (identity).
`findingsSync.markSynced`/`markPromoted`, `consolidator` (return contract), `buildSyncReport`, **and
`sessionRunner.finalizeRun`** re-key from `captured_at` to `finding_id` **in lockstep**, but
`captured_at` **stays the chronological sort key** in `consolidator.groupAndSort` (finding_id is not
chronological). A back-fill stamps `finding_id` on any pre-existing findings; the name is namespaced
to avoid QPO's `AF-*`. `findings_captured` is counted from the per-scenario file, never a shared
delta.
**O(N²) note:** each commit is O(N) (`reconcileFromDisk` reads all scenarios; `aggregateRunUsage`
reads all sidecars). At N=72 the serial section is ~1–3% of wall-clock — the 5× speedup is real — but
make the commit incremental before raising the lane cap or N≫72.

### 6.4 C3 — error channel  [P1]
A **version-aware capability adapter** (no console/network `--clear` exists — only cookie/storage
clears) reads via a **timestamp high-water-mark**: record watermark → act → read `console error` +
`network` entries with `ts > watermark`, normalized to `{level,url,status,message,ts}`; CLI version
in `run.json`; if no channel maps, C3 disables + reports. **Cross-channel dedup** (a failure appears
in console + network, twice in network). **Allowlist:** conservative, **per-entry-scoped, every
suppression logged with the matched rule + raw signal, unknown → not suppressed**. **Transients
retained** as intermittent candidates `{reproductions, attempts, confidence}`. Surviving signals →
product-defect candidates. Report-only. Catches 5979 (console) / 5986 (network).

### 6.5 C2 — simple adversarial probes  [P1]
Capped, generic probes (no oracle needed): **undo/redo** then assert full restore (→5987);
**residual sweep** of source after move/delete (→5989/5988); **config-dialog survival** — open the
copied widget's config, assert it opens + saves (→ config half of 5982). Known-gaps handling split:
keep affordance suppression, remove the global STOP. (In-place persistence is §6.8, Phase 2.)

### 6.6 C4 — product-defect pipeline  [P1]
Per-scenario `product_defects.jsonl`, own lock-guarded merge. Record `{detected_at, scenario_id,
lane, generation, severity, title, fingerprint, observed, expected, source, inv_id?, confidence?,
intermittent?, evidence:{screenshots[],console[],network[]}, redaction_applied, triage_state,
issue_url?}`. **Fingerprint** = hash(source + normalized signal + operation [+ minted inv_id when
C1, P2]); deterministic. Redaction strips creds/session/hostnames. **Defect-report dedup runs ONLY
at Stage 8/9 triage**, never during candidate generation (else T2 is circular). Stage 8 reports;
Stage 9 files issues only behind `--file-defects` + severity gate, precision-gated on holdout.

### 6.7 C1 — invariant oracle (two-stage content-key)  **[P2 — deferred]**
QPO emits `invariants.json` (post-Phase-5b APPLIED-only; ALREADY_COVERED excluded — it is pre-fill
at `buildXfAuditorPrompt.mjs:56-57`). **Add `operation_class`** to the article frontmatter +
`xfReservoirProjection` + auditor output (authorable from `applies_when`), and derive it on the
qa-browser-test side from the matrix `operation`. **Two-stage binding:** (1) bind by `operation_class`
at bind time (robust to the planner's id-renumbering — the R2 `[XF-id]` join key was non-injective);
(2) gate the assertion on a **runtime-observed** predicate the executor computes (e.g. `co_copied` /
`group_vs_lone` — `relocation.md:18-39` shows this is only knowable after the op runs). This avoids
false-firing the association-parity invariant on the lone-selector control (the T2 "0 false defects"
bar). `inv_id = hash(pattern_id + invariant_index)` over the **article** frontmatter (stable), not
the auditor's per-run text. Gate on post-planner binding success; unbound → intent-only, reported.
A violated invariant forces FAIL + a product-defect candidate.

### 6.8 In-place persistence probe (scratch Save-As → direct-Save)  **[P2 — deferred]**
The dirty-flag/persistence class lives on the **direct-save** path, and Save-As takes a *different*
path (`xf_post_save_dirty_flag_clearing…md:22`) and **displaces the editor onto the copy**
(`dashboard-authoring.md:204`). So the probe: scratch **Save-As** to create an isolated throwaway
(`qa-<run>-scratch-<scenario_id>-<gen>-<rand>`), then **direct-Save** the scratch (exercises the
dirty-flag path on an isolated object), assert persistence on reopen, **delete the scratch, and
reload canonical `/edit`** before continuing. Gated on the §6.1 preflight's concurrent-Save-As check.

### 6.9 Deferred (separate audited contracts) ALREADY_COVERED attachment; execution→reservoir feedback.

### 6.10 Three-tier eval  [T1 capture is Phase-1 step 1]
Replace the stub `benchmarks/adapter.mjs` (`runStage→{ok:true}`, stages 6–9 excluded). **T1
trace-replay** (CI, deterministic): a **state-sequenced** corpus (pre/post/post-undo/post-reopen) +
per-retry traces, so it can exercise the C2 probes and the C3 intermittency classifier; gates C1
(P2)/C2/C3 *logic*, not live isolation. **T2 live golden-environment**: pinned defective build → true
catch rate + lane isolation + fenced recovery. **T3 holdout** (NOT BCED-4819): a feature from
BCDA-9155, BCIN-2681, BCIN-3830, BCIN-7289, BCIN-7624, BCIN-976. **Fixture provenance is an
artifact:** every defect-targeted fixture cites the `pattern_id` + quoted `applies_when` clause;
review fails if its only justification is a BCED key.

---

## 7. Build sequence

### Phase 1 (ship first)
1. **Contracts + T1 capture (gating).** **C-Iso** (per-scenario staging under `attempts/<gen>/`,
   capture routing, `finding_id` identity, lockstep re-key keeping `captured_at` as sort key);
   **C-Fence** (generation + orchestrator-observed liveness + `close`+verify + fenced promote +
   **flock** single-writer + atomic `task.json` + keep prerequisite gate); **C-Cap** (capability
   adapter + watermark + version pin; `product_defects.jsonl` schema/validator/redaction/fingerprint
   sans inv_id). **T1 capture (do first, time-sensitive):** state-sequenced + per-retry traces of all
   11 BCED-4819 defects on the current defective build + controls, before the High fix PRs merge.
2. **C3 detection logic** — adapter + watermark dedup/allowlist/fingerprint + trace-replay evals
   (5979/5986) + negative controls. No live executor wiring yet.
3. **C3 + simple C2 executor wiring** — the live console/network read loop + undo/residual/config
   probes in the executor prompt; known-gaps split.
4. **Per-lane parallel** — Stage 5.5 preflight (N editors + 2 concurrent Save-As), per-lane sessions,
   round-robin, fenced recovery + journal; concurrency + crash-recovery stress tests; **live-golden**
   eval + the 5-lane==1-lane equivalence test. `--lanes N` (default 4, cap 5).

### Phase 2 (after Phase 1 validates on BCED-4819)
5. **C1 invariant oracle** — QPO `operation_class` + `invariants.json` + minted `inv_id` + two-stage
   content-key binding + executor invariant verification + runtime predicate; `relocation.md` reframe.
6. **In-place persistence probe** (scratch Save-As → direct-Save → reload canonical).
7. **Feedback + issue filing** — §6.9 + `--file-defects`, gated on holdout-measured precision.

Each item: atomic, test-first. Pure logic unit-tested with real values; subprocess smoke tests;
concurrency + crash-recovery + verdict-equivalence stress tests. Before raising the lane cap or N≫72,
make `commitUnit` incremental (§6.3).

---

## 8. Fallback & degradation (explicit, never silent)
- Preflight: server rejects N concurrent editors → fewer lanes/serial; rejects concurrent Save-As →
  Phase-2 persistence probe disabled; both reported.
- Subagent timeout → `close` + verify-gone, fresh session, redispatch (safe; canonical never saved).
- Orphan scratch (delete failed / zombie mid-Save-As) → GC by `qa-<run>-scratch-` prefix at end-of-run.
- CLI lacks console/network → C3 disabled; reported.
- (P2) no `invariants.json` / unbound invariant / hash drift → that invariant degrades to
  intent-only; reported.
- Provisioning/scheduler failure → 1 lane (sequential); reported.

---

## 9. Scope (corrected paths; honest blast radius)
- **qa-browser-test** (`skills/qa-browser-test/scripts/lib/`): `runStage.mjs`, **`atomicUnitCommit.mjs`**
  (flock + generation), **`reconciler.mjs`** + **`eventsLogger.mjs`** (lock-guarded, atomic),
  `runUsageAggregator.mjs`, `findingsTracker.mjs`, `screenshotAuditor.mjs` (disable cross-lane sweep),
  `sessionBootstrap.mjs`/`sessionName.mjs` (per-lane), `scenarioRunner.mjs` + the spawn manifest /
  executor prompt, `subObjectV1.mjs` (keep prerequisite gate, drop ordering), `parseTestProgress.mjs`.
  Fan-out helper: `skills/ci-batch-report/scripts/sliding-semaphore.mjs`.
- **strategy-test (cross-skill, `lib/strategy-test/`):** `findingSchema.mjs` (stop stripping; add
  `finding_id`/severity), `sessionRunner.mjs` (`captureFinding` per-unit routing; **`finalizeRun`
  re-key call site**), `findingsSync.mjs` + `consolidator.mjs` (re-key, keep `captured_at` sort);
  `bin/strategy-test-run`.
- **(P2) qa-plan-orchestrator:** add `operation_class` to the XF article schema +
  `xfReservoirProjection.mjs` + `buildXfAuditorPrompt.mjs` output; emit `invariants.json`.
- **github-issue-creator** (`lib/github-issue-creator/`): consume `product_defects.jsonl` behind a flag.
- **benchmarks/eval:** replace the stub adapter; add live-golden + holdout.
- **CLI setup:** capability adapter + version pin. **SKILL.md:324** updated to stop contradicting the
  parallel contract.
Out of scope: plan template leaf grammar; ALREADY_COVERED attachment + reservoir auto-ingestion.

---

## 10. Risks & mitigations
- Double-exec / dirty shared object → no canonical persistence + `close`+verify + fenced promote +
  prefix-GC of orphan scratch.
- Record loss/misattribution → per-scenario ownership + `finding_id` + flock merge.
- Concurrent-mutating-editor unproven → preflight tests 2 concurrent Save-As; persistence probe gated
  + serial fallback; SKILL.md contract updated.
- (P2) false invariant defects → APPLIED-only + two-stage (operation bind + runtime gate) keeps the
  lone-selector control clean; unbound → intent-only.
- Circular validation → defect-report dedup only at triage; T2 overlay OFF; fixture-provenance
  artifact.
- O(N²) commit at large N → incremental commit before raising cap.

---

## 11. Defect → mechanism (intent / eval targets — NOT a coverage claim)
| Defect | Mechanism | Phase | Fixture |
|---|---|---|---|
| 5979 JS crash | C3 console | **1** | group w/ filter |
| 5986 server error | C3 network | **1** | multi-chapter w/ content |
| 5987 destructive undo | C2 undo | **1** | — |
| 5989 residual frame | C2 residual | **1** | — |
| 5988 no placeholder | C2 residual | **1** | — |
| 5982 config unusable | C2 config-survival | **1** (config half) | selector w/ push-behavior |
| 5982 push-behavior change | C1 invariant | 2 | selector w/ push-behavior |
| 5983 element-filter target | C1 invariant (runtime co_copied gate) | 2 | — |
| 5981 select-target lost | C1 invariant | 2 | — |
| 5985 auto-narrative target | C1 invariant | 2 | group w/ auto-narrative |
| 5991 window size | C1 / C2 | 2 | — |
| 5984 layer-panel menu | weak — affordance-class | — | honest gap |

**Phase 1 targets 4 High + the config half of a 5th**, via the cleanest mechanisms. 5984 weakest.

---

## 12. Open questions
- **Resolved:** conflict-scheduler removed; heartbeat dropped; `kill`→`close`; lock-enforced commit;
  `finding_id` keeps `captured_at` sort; scratch naming = `qa-<run>-scratch-<sid>-<gen>-<rand>`.
- (P2) exact runtime predicate the executor computes for each invariant's content gate.
- Watermark resolution sufficient to attribute C3 events per operation under one page-load — confirm
  in the capability adapter.
- When to make `commitUnit` incremental (before lane cap raise / N≫72).

---

## 13. Validation protocol (anchored on BCED-4819)
**Ground truth:** the 11 filed defects (scorer) + the 63-PASS baseline (before) + the build still
exhibiting the open defects.
- **T1 (CI):** state-sequenced + per-retry corpus. Pass: each defect's fingerprint fires on its
  positive sequence; controls fire nothing. Gates C2/C3 (Phase 1) and C1 logic (Phase 2) — not live
  isolation/recovery.
- **T2 (live before/after, overlay OFF, report = scorer only):**

  | Metric | Baseline | Phase-1 bar | Phase-2 bar |
  |---|---|---|---|
  | High recall | 0/6 | ≥4/6 (5979,5986,5987,5989) w/ correct fingerprint | ≥5/6 (+5982/5983) |
  | False defects on controls | n/a | **0** | **0** (lone-selector must NOT flag) |
  | No-regression | 8 BLOCKED correct | stay correct; genuine PASSes stay PASS | same |
  | Parallel equivalence | sequential | 5-lane==1-lane for all 72; forced lane-kill recovers same verdict | same |
- **T3 (holdout, NOT BCED-4819):** a feature from §6.10.
**Validity threats:** no peeking (overlay OFF; dedup only at triage); pattern-derived fixtures
(provenance artifact); pinned defective build (capture T1 positives before the High fixes merge —
§7 Phase-1 step 1); BCED-4819 proves the gap is closed, only T3 proves generalization; 11 defects/1
feature is a small sample.
**Definition of done (Phase 1):** T1 green in CI for C2/C3 + T2 Phase-1 bar (≥4/6, 0 false on
controls, parallel-equivalent) + T3 non-trivial recall on ≥1 unseen feature.
