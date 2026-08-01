# The e2e run, watched — every phase's inputs, artifacts and reasoning, checked on the dashboard

Paste the block below as a session brief. It is self-contained.

**Model:** Opus. **The operator drives this one** — the agent runs each phase and prepares the
check, the human looks at the screen and rules. See "Why a person has to look"; this is not
delegable in its current form.

**The post-fix two-arm run closes four things at once:** EYE checks **1.6**
(dashboard appearance with real artifacts), **3.9** (a raw `.patch` renders readably), **3.7** (the
recall re-run against the golden change set) and the phase-by-phase eyeball itself. Those three
checks used to live in [`eye-checks.md`](eye-checks.md) Phase 2; they are here now, because they
are answered *during* the run, phase by phase, not by one look afterwards.

**Runs before [`model-tier-ab.md`](model-tier-ab.md).** Scoring two model arms on a page that
misreports what each arm consumed would measure the page, not the models.

## 2026-07-31 audit closeout — fixes now precede both arms

The first exhaustive Arm A, run `20260731T052706Z-a69402a8`, completed phases 0–6 and was
correctly refused by Phase 7. The P1 `history-list-platform-support` dimension grouped Library and
Workstation as two representatives of one class without shared-path/common-oracle evidence or a
grounded promotion. No final plan was written. Arm B was deliberately not started.

The complete evidence and ordered fix list are in
[`2026-07-31-bcin-8194-dashboard-eyeball-findings-2.md`](../../handoffs/2026-07-31-bcin-8194-dashboard-eyeball-findings-2.md);
[part 0](../../handoffs/2026-07-31-bcin-8194-dashboard-eyeball-findings-0.md) and
[part 1](../../handoffs/2026-07-31-bcin-8194-dashboard-eyeball-findings-1.md) retain the
phase-by-phase source evidence. Implement the repair batch from
[`fix-dashboard-eyeball-findings.md`](fix-dashboard-eyeball-findings.md).

**Do not resume that run and do not launch Arm B yet.** The new sequence is:

1. fix the full finding set with TDD and merge it;
2. run the scoped suites, dashboard suites, full `npm test`, and both ratchets;
3. create a **fresh exhaustive Arm A** with the same request, Figma URL, cutoff, provisional
   escape hatch, and dry-run flag;
4. require Arm A to finalize and re-run all four dashboard checks;
5. only then launch Arm B with `--reuse-evidence-from <NEW-ARM-A-RUN-ID>`;
6. compare the two new final plans.

The commands below remain the canonical post-fix commands. Any reference to “Arm A” below means
the fresh post-fix Arm A, not `20260731T052706Z-a69402a8`.

---

Run `qa-plan-orchestrator` end to end, one phase at a time, and after each phase rule on whether
the run is HONESTLY REPRESENTED in the run-trace dashboard: are the inputs it really read shown,
is the raw prompt on disk, are the artifacts it really wrote shown and browsable, and does the page
say how that evidence was USED. All six stages of
`plans/2026-07-30-bcin-8194-annotation-fixes.md` are implemented and merged — Stage 6 is
[PR #544](https://github.com/xuyin_mstr/qa-skills/pull/544), merge commit `ebf43b2e`. **There is no
Stage 7.** This is a verification phase added after the fact, because the six stages fixed the
declaration machinery and every number they report was measured by *replaying* a finished run
through the current code (handoff Gotcha 21) — nobody has watched all fourteen phases render while
a run was in flight.

**Read `docs/handoffs/2026-07-30-bcin-8194-annotation-fixes.md` first** — particularly Gotchas 5,
6, 16, 19, 20 and 21, which decide whether what you see is a defect or the design. Cut a fresh
worktree from `origin/main`; `npm ci` if `node_modules` is empty.

## Budget — TWO arms

Measured from the 2026-07-28 run, per arm: **~6.4 hours wall clock, ~270k tokens, and 5 of its 14
stage attempts errored and needed intervention.** Two arms, so **~13 hours and ~540k tokens**, plus
the pauses. Arm B should be cheaper in practice — `--reuse-evidence-from` skips three of its four
phase-1 legs — but budget as though it is not.

**This is not an unattended run.** The decisions are already made: feature **BCIN-8194**, both arms
(exhaustive and legacy), `--dry-run`, and operator-supplied Figma frames.

## How to start the run — the feature is BCIN-8194

**The "prompt" is `--request-file`, and it is plain natural language** — the words you would say to
a colleague, not a command line and not a template. It lands in `task.raw_user_request_text` and in
`run.json`'s `operator_request` beside its `sha256`, and the dashboard reads it from there.
**First capture wins**, so write it BEFORE the run starts; a later invocation cannot replace it,
only amend it.

Write it to `output/.requests/BCIN-8194-eyeball.md`, in prose:

```
Generate a QA test plan for BCIN-8194 — allow creating snapshot subscriptions with the
option to enable or disable email notifications.

This is a parity port of the MicroStrategy Web History List subscription behaviour, and it
lands across five clients: Library web, Workstation, BI Web, Android and the mobile Apple
client, plus the admin REST layer and the I-Server delivery engine underneath them. Treat
the cross-client differences as the risk: each client reads its own localization string,
each has its own privilege check, and the mobile clients gate on server version.

I care most about the cases where email is suppressed but the subscription still has to
deliver a snapshot, and about the privilege combinations where the toggle should not be
offered at all.

The Figma frames are already captured to disk — read them from
output/qa-plan-orchestrator/BCIN-8194/runs/20260717T011413Z-6d796d22/context/figma_frames
rather than capturing live, and cite each UX claim by the PNG filename it came from.
```

That is genuinely all — no flags inside the file, no key/value pairs. The orchestrator mines it for
the seed Confluence URL, supporting issue keys and research topics on load.

**BCIN-8194 has already answered its ask-once gates**, so the command is shorter than the general
case. All three shards exist on disk:

| Shard | Answer already recorded |
|---|---|
| `references/design-map/BCIN-8194.json` | `design_ingestion: ingest`, with the real design page URL, decided by `xuyin` on 2026-07-28 |
| `references/parity-map/BCIN-8194.json` | `feature_type: parity-port`, `legacy_reference: MicroStrategy Web History List subscription`, `capability_applicability: required` |
| `references/collapse-map/BCIN-8194.json` | three backfilled collapse decisions (one `reject`, two `accept`) |

So **phase 0 will not halt at exit 7 and phase 2.5 will not halt at exit 5** — those are answered
forever. A NEW collapse proposal can still halt at exit 8, and should: answer it and `--resume`.

### Figma: you still need `--figma-url`, even with your own snapshots

**An operator-supplied snapshot directory and `--figma-url` are not alternatives — you need both.**
They feed different phases, and dropping the URL silently disables the leg that would read your
snapshots:

- **Phase 0.5 is an AUTH gate on the live URL.** It never looks at a local directory. It probes
  Figma through the two tiers in `references/ux-evidence-preflight.md` (tier 1 reuses your already
  logged-in Chrome via MCP, tier 2 opens a browser to log in by hand).
- **Phase 1's figma family is what actually consumes frames**, and it is the leg that reads an
  operator-captured directory.
- **`figma` enters `requested_source_families` ONLY when `task.seed_figma_url` is non-empty**
  (`runtimeInputNormalization.mjs:60`). No URL → no figma family → phase 1 writes no
  `figma_metadata_` artifact at all → **your snapshot directory is never opened.**

A fresh run mints a new `task.json`, so the seed URL from the 2026-07-28 run does not carry over and
must be passed again. It is:

```
https://www.figma.com/design/bqGDtdDR9hYIczTfVcVWwc/Snapshot?node-id=4432-5459
```

**There is a precedent for exactly this, on this feature.** The 2026-07-28 run's
`figma_metadata_BCIN-8194.md` records its own capture method verbatim: *"Frames were
operator-captured to disk on 2026-07-17 and read from ... This agent did not open a browser and did
not capture live from figma.com."* — 12 authoritative PNGs, each cited by filename.

**The frames are here** (operator-confirmed 2026-07-31, 12 PNGs, the same authoritative
`Screenshot 2026-07-17 at 10.02.*` / `10.03.*` set):

```
output/qa-plan-orchestrator/BCIN-8194/runs/20260717T011413Z-6d796d22/context/figma_frames
```

Note that is under the **2026-07-17 run's** context directory, not the 2026-07-28 one and not the
feature-level `context/` path the old metadata file names — that path no longer exists. **Name this
directory explicitly in the request file**, so the phase-1 figma agent reads frames from disk
instead of trying to capture live, and cites each claim by filename as the previous run did.

Pass `--allow-provisional-ux` only as an explicit fallback: if neither auth tier reaches Figma,
phase 0.5 stamps the run provisional and proceeds instead of halting at exit 3. In that state the
phase-1 Figma agent is required to record deferred evidence using only non-visual context; it must
not capture, read, or reuse frames, even when a prior-run frame directory is named in the request.
Therefore a provisional Arm A is not valid live visual evidence: record the marker and rerun after
authentication (or complete the documented `--refine` capture flow). The 2026-07-28 run passed the
gate cleanly — `provisional: []` — so it may well pass again.

### Arm A — fresh post-fix exhaustive run, live evidence, full eyeball

```bash
export FQPO_EXHAUSTIVE_DRAFT=1
bash skills/qa-plan-orchestrator/scripts/run.sh BCIN-8194 \
  --request-file output/.requests/BCIN-8194-eyeball.md \
  --figma-url "https://www.figma.com/design/bqGDtdDR9hYIczTfVcVWwc/Snapshot?node-id=4432-5459" \
  --allow-provisional-ux \
  --as-of 2026-07-19 \
  --dry-run
```

- **`--dry-run`** — confirmed: this is a verification run, so the phase-7 Feishu notification is
  suppressed. Everything else still runs, including the wiki candidate write.
- **`FQPO_EXHAUSTIVE_DRAFT=1`** must be exported before phase 3, which stamps `task.drafting_mode`
  once and makes it sticky for the run.
- **No `--reuse-evidence-from` on this arm.** The point is to watch a live phase-1 fetch.

**Record Arm A's run id** — Arm B needs it. It is the directory name under
`output/qa-plan-orchestrator/BCIN-8194/runs/`.

### Arm B — only after the fresh Arm A finalizes; legacy, same evidence, phase-4 band only

Run this AFTER Arm A finishes and is finalized (a fresh start is refused while an unfinalized run
exists, exit 3, and it prints the resume command). Record Arm A's exact run ID when it starts and
use only that ID below; do not infer it from the newest directory. Before starting Arm B, verify
that the recorded run owns `qa_plan_final.md` and that provisional UX did not fire.

```bash
ARM_A_RUN_ID="<exact finalized Arm A run ID recorded when Arm A started>"
test -f "output/qa-plan-orchestrator/BCIN-8194/runs/$ARM_A_RUN_ID/qa_plan_final.md"
unset FQPO_EXHAUSTIVE_DRAFT
bash skills/qa-plan-orchestrator/scripts/run.sh BCIN-8194 \
  --request-file output/.requests/BCIN-8194-eyeball.md \
  --figma-url "https://www.figma.com/design/bqGDtdDR9hYIczTfVcVWwc/Snapshot?node-id=4432-5459" \
  --allow-provisional-ux \
  --as-of 2026-07-19 \
  --reuse-evidence-from "$ARM_A_RUN_ID" \
  --dry-run
```

`--reuse-evidence-from` is deliberate here and does the opposite job from Arm A: it carries jira,
confluence and figma forward from Arm A so the arms differ by the FLAG rather than by two separate
fetches. Two caveats to record rather than fight: **github, sibling-plan and wiki retrieval always
re-run** regardless of reuse, so those three are not controlled; and reuse sends phase 0.5 down its
`evidence_pass` short-circuit instead of the probe, which is a different path from Arm A — useful
to see, but note it in the eyeball rather than comparing the two phase-0.5 renderings as like for
like.

**Do not repeat the full eyeball on Arm B.** Arm A is the eyeball. On Arm B, look only at the
phase-4 band — 4a, 4c, 4b — plus phase 7's final plan, which is what the comparison needs.

The full flag-by-flag "what happens if I omit this" table is in
[`README.md`](README.md#what-each-input-does-and-what-happens-if-you-omit-it).

### The backtest cutoff — `--as-of 2026-07-19`, on BOTH arms

Added 2026-07-31, after [`fix-backtest-leakage.md`](fix-backtest-leakage.md) landed (PR #570, merge
commit `47d5a85b`). BCIN-8194 is a shipped feature whose tree has grown three post-release members —
`BCIN-9138` (2026-07-20) and `BCIN-9165` (2026-07-21) through the parent field, `DOC-832`
(2026-07-21) via `linkedIssues` — and the 2026-07-28 run already keys two of its 21 change ids to
`BCIN-9138`. This run is the artifact later calibrations are scored against, so producing it with
the leak open bakes post-release knowledge into that baseline.

Both commands above include:

```
  --as-of 2026-07-19 \
```

**Arm B needs it on its own command line.** This is the trap. `--reuse-evidence-from` carries jira,
confluence and figma forward but ALWAYS re-runs the GitHub leg, the excluded keys are deliberately
still present as *marked rows* in the carried-forward inventory table, and the mode is stamped
per-run into `task.backtest` — a new run means a new `task.json`. An Arm B launched without
`--as-of` re-admits all three keys into its GitHub search and produces a leaky arm beside a clean
one.

**Verify the cutoff before spending 13 hours on it** — the tree has grown twice already:

```bash
node skills/qa-plan-orchestrator/scripts/backtestCutoffProbe.mjs BCIN-8194 --as-of 2026-07-19 --expect-excluded BCIN-9138,BCIN-9165,DOC-832
```

Exit 0 means the excluded set still matches exactly. **A non-zero exit means the tree changed and
the cutoff needs re-deciding — not that the expectation should be edited to match.**

Then verify it held, per arm, before reading any result: open
`context/backtest_cutoff_BCIN-8194.md`. Every tree member appears with its date and verdict, and
`status` must read `ok` — `partial` means some member had no resolvable creation date and was
retained unverified, `failed` means the tree could not be resolved and NOTHING was excluded. Both
JSON and markdown forms are declared phase-1 outputs on a backtest run, so they are also part of the
phase-1 artifact check above.

**If you decide to run WITHOUT the cutoff** — defensible if you only want the dashboard eyeball and
the exhaustive/legacy delta — say so explicitly in the run record and do NOT let the result be
reused later as a calibration baseline. A contaminated run being quietly promoted into a baseline,
once nobody remembers which mode produced it, is the failure the whole control exists to prevent.

Expect halts and do not read them as failures. **Exit 5, 7 and 8 are ask-once gates** — answer and
`--resume`. A halt is itself worth eyeballing: the halt document and the failed step should both be
visible on the page, not only in the terminal.

Drive it phase by phase — `scripts/run.sh` is the phase-order authority, and
`scripts/lib/runPhase.mjs <phase> <KEY> <RUN_DIR>` runs a single phase. After each returns, STOP
and do the four checks before starting the next.

## Why a person has to look

Handoff Gotcha 6: **screenshot capture through the browser pane returns blank frames against this
dashboard.** Stage 1's own visual polish check was never performed for exactly that reason. An
agent can read the DOM and assert a row exists. It cannot tell you the page is confusing, that a
heading lies, or that a table is unreadable at the width it renders at. That judgment is the
deliverable.

The dashboard on **port 4317 is the operator's own long-running instance — use it, do not restart
it and do not take the port.** If the agent needs its own for DOM inspection, use 4318:

```bash
node tools/run-dashboard/server.mjs --port 4318
```

The run's URL is `http://localhost:4317/#qa-plan-orchestrator/<KEY>/<RUN_ID>`.

## The four checks, at every phase

**1. Are the phase's INPUTS saved and shown?** Everything the phase read appears under `inputs`,
and every row opens. For a dispatching phase that is **two rows per subagent call, not one** — the
rendered prompt AND the dispatch manifest are both inputs (a deliberate Stage 1 decision).

**2. Is the RAW PROMPT on disk, and does it open?** Not just a row bearing a filename — click it.
A prompt path that 404s, downloads, or renders as an unreadable blob is a finding, and so is a
prompt whose content does not match what the phase claims it asked for. For phases that dispatch no
agent, the analogue is the query that drove retrieval — see phase 0 below.

**3. Are the phase's declared ARTIFACTS saved, shown, and browsable?** Compare three things and say
which disagree: what the phase DECLARES, what the page RENDERS, and what is actually on disk in the
run dir. Open each one.

**4. Does the page document HOW the evidence was USED?** This is the non-mechanical one and the
reason a person is looking. A phase can list every file it read and still leave a reader unable to
say what it did with them.

### Worked example — phase 1, the GitHub leg

1. **Inputs saved?** The GitHub fetch is a subagent dispatch, so `inputs` must show the rendered
   prompt AND the dispatch manifest for the `qa-evidence-github` call.
2. **Raw prompt on disk?** Open it. It must NAME every linked Jira key it resolved — Stage 3 step 3
   made that a requirement, and a prompt naming none is the regression it was written against.
3. **Artifacts saved and shown?** Phase 1's GitHub family declares four paths:
   `github_diff_<KEY>.md`, `github_raw_diff_<KEY>/index.md`, `github_traceability_<KEY>.md` and
   `evidence_state_<KEY>.json`. All four render under `outputs`, all four open.
   **`github_raw_diff_<KEY>/` is where check 3.9 gets answered** — open an actual `.patch` and
   confirm it renders readably rather than downloading. Stage 1 added `.diff`/`.patch` to the
   server's `TEXTUAL` set; no run has emitted one yet, so this is the first look.
4. **How was the PR used?** From the page alone, can a reader say which PRs were found, why each
   earned its row, and what was concluded from its diff? Every row should carry a `state` column
   (`merged` / `open`, closed-unmerged excluded), and the raw-diff index should map every
   `change_id` to its patch file and its traceability row.

**Check 3.7 is also answered here**, once, and it is one call to `compareChangeSetRecall`. **Which
fixture depends on whether you ran with `--as-of`** (see "The backtest cutoff" below):

- **No cutoff** — compare against
  `scripts/test/evidence/fixtures/github_change_set_BCIN-8194.golden.json`. Fewer than the golden
  21 is a regression; extras are not a failure (the pilot's own key expansion was incomplete by
  design).
- **With `--as-of 2026-07-19`** — pass `mode: 'backtest'` and the `excluded_change_ids` from
  `scripts/test/evidence/fixtures/github_change_set_BCIN-8194.backtest.golden.json`, and score
  against that file's **18** ids. Two excluded ids (`PR-23950`, `PR-23969`) were reached by the
  pilot only through `BCIN-9138`, a defect created 2026-07-20; `PR-24100` was reachable only by
  code adjacency through `BCIN-9168`, created 2026-07-21. Under the cutoff all three are
  unreachable by design and their absence is NOT a regression. **Rediscovering any one is a
  FAILURE**, reported by the comparator as `leaked`: it means the exclusion did not hold and the
  run's evidence is contaminated.

Comparing a cutoff run against the 21-id fixture reports a recall regression that is actually the
exclusion working — do not "fix" that by editing the live fixture, which is the record of what the
pilot found. This only applies if the run's feature IS BCIN-8194 — against any other feature,
record 3.7 as not applicable rather than inventing a comparison.

## Per-phase checklist

Fourteen phases in `PHASE_TO_GATE` order. Where a row says "read the declared list off the page",
that is deliberate: the exercise compares declaration against reality, and handing over a tick-list
would let a wrong declaration pass. The anchor facts below are verified in source.

| # | Phase | Anchor facts | The "how was it used" question |
|---|---|---|---|
| 0 | `phase0` runtime setup | Writes `task.json` + `run.json` — the one input EVERY phase declares — plus `runtime_setup_<KEY>.json`. Phase 0 is the only phase where absent state files are normal. It dispatches no drafting agent; its one `OrchestratorSpawnSignal` is the catalog-reindex preflight. | See "Retrieval quality" below — phase 0 is half of it. Also: does the page show which credentials resolved and which did not? Stage 2 made phase 0 stop claiming success on missing env, so a `missing_env` **step** should be visible and counted in `errors_recorded`. |
| 0.5 | `phase0_5` UX preflight | **Four terminal paths, and they are not equally visible.** No `--figma-url` → logs `PHASE_0_5_SKIPPED: no --figma-url`, saves state, returns — **and records NO step at all** (`runPhase0_5.mjs:51-55`). Carried-forward figma evidence → short-circuits BEFORE the probe and records `EVIDENCE_STEP` with status `ok` and the reused families + metadata bytes. `--allow-provisional-ux` → `PHASE_0_5_PROVISIONAL`, stamps the task. Otherwise `PHASE_0_5_COMPLETE`, or halt exit 3. | **This is a specific finding to confirm.** The operator's rule is: if the figma evidence is already supplied or carried forward, the probe should not re-run AND the skip should be RECORDED. The short-circuit is correct and does record a step. The `no --figma-url` path records nothing, so on the dashboard phase 0.5 renders as having done nothing — indistinguishable from "never ran". Confirm on screen, and if it reads that way, that is a `recordStep(..., 'skipped', 'no_figma_url')` fix. |
| 1 | `phase1` evidence gathering | Declares PER REQUESTED FAMILY, never a flat list (Gotcha 16). jira → `jira_issue_`, `jira_related_issues_`; confluence → `confluence_design_`, `design_contracts_`; github → the four above; figma → `figma_metadata_`. Plus `phase1_<family>_output.md` per dispatch and the supporting-issue pair when requested. Was **13 declared outputs, up from 4**. | The worked example above, per family. For jira: does the page show the `## Linked Key Inventory` table and the harvested comment stream, or just a filename? |
| 2 | `phase2` artifact index | Writes exactly `context/artifact_lookup_<KEY>.md`. | Does the index list what phase 1 actually produced, and is each entry clickable through? |
| 2.5 | `phase2_5` coverage spine | Writes `coverage_spine.json`. Can halt exit 8 and write `halt_phase2_5_collapse.md`. | If it halted: **is the halt document reachable FROM THE DASHBOARD**, not only from the terminal? Check 6.7 already ruled the document readable on its own; this asks whether a dashboard-dwelling operator ever sees it. |
| 3 | `phase3` coverage mapping | Writes `coverage_ledger_<KEY>.json` + `.md`. READS `coverage_spine.json`. **Stamps `task.drafting_mode` ONCE** (`postValidatePhase3.mjs:91`) — this is where exhaustive mode becomes sticky for the run. | Does the ledger visibly derive from the spine? Check `coverage_spine.json`'s `touched_by` on the artifact panel — Stage 4 took it from 1 to 9. Also: is the drafting-mode stamp visible anywhere? A run's whole phase-4 shape depends on it. |
| 4a | `phase4a` subcategory draft | Reads `coverage_spine.json`. Dispatches `qa-subcategory-drafter` — whole-ledger in legacy mode, **one shard per ledger section in exhaustive mode**, so expect several dispatches. | Can a reader see which ledger rows became which scenarios? In exhaustive mode, are the shards distinguishable from one another? |
| 4c | `phase4c` compress | **The default is `legacy`, NOT exhaustive** — see "Legacy vs exhaustive" below. With the flag exported, 4a shards by ledger section (several parallel dispatches, not one). Phase 4c first finds similar titles at `COMPRESS_GROUP_THRESHOLD=0.8`, then dispatches only pairs that satisfy the unchanged merge licence: same subcategory, same `Applies to:` surface, same `Iterates:` dimension, and identical steps/expected results modulo the iterated value. Each accepted group goes to `qa-compress`; the phase writes `context/coverage_preservation_audit_phase4c_r<round>.json`, one audited row per merged candidate. Nothing is ever dropped, only merged or moved out-of-scope. Its own fatal signals: `HALT_PHASE4A_SHARD_COLLISION`, `HALT_PHASE4C_SURVIVOR_NOT_FOUND`, `PHASE_4C_INVALID_DISPOSITION`. | Is the audit sidecar on the page, and can a reader see WHICH candidates merged into which survivor? That sidecar is the whole "nothing was dropped" claim — if it is written but not rendered, the claim is unverifiable from the dashboard, which is exactly the class of defect this eyeball exists to find. **If you forgot the flag**, do not treat the skip as a defect — but do check that a phase which legitimately did not run says so, rather than rendering as an empty phase that reads like a failure. |
| 4b | `phase4b` top-category draft | Reads `coverage_spine.json`. | Is the regrouping visible as a transformation of 4a's (or 4c's) output, or does 4b look like it started from nothing? |
| 4.5 | `phase4_5` XF audit | Writes `xf_audit.json`, declared as a shared input for `phase5b` too. Also writes **`xf_feature_keyword_bag.json` at the run-dir root** — the operator-facing retrieval debug artifact. | See "Retrieval quality" below — phase 4.5 is the other half. Also: does the page show one verdict per reservoir pattern (APPLIED / ALREADY_COVERED / SKIPPED), or only that the audit ran? |
| 5a | `phase5a` review & refactor | Reads `coverage_spine.json` AND `xf_audit.json`. Writes `review_notes_<KEY>.md`, `review_delta_<KEY>.md`, `phase5a_round_feedback.md`. Often MULTIPLE attempts — the 2026-07-28 run had `phase5a::1` and `phase5a::2`. | With more than one attempt, can a reader tell the rounds apart and see what changed between them? Each attempt keeps its own invocation row for exactly this. |
| 5b | `phase5b` checkpoint refactor | Reads `xf_audit.json`. Writes `checkpoint_audit_<KEY>.md`, `checkpoint_delta_<KEY>.md`, `phase5b_round_feedback.md`. | Same as 5a. Are the checkpoints and their verdicts legible? |
| 6 | `phase6` quality refactor | Reads `coverage_spine.json`. Writes `quality_delta_<KEY>.md`. | Does the delta show what the layering pass changed, or only that it ran? |
| 7 | `phase7` finalization | **Three outputs, not one.** (a) `qa_plan_final.md`. (b) the **`qa_execution_contract.json` sidecar**, written atomically beside it and logged as `PHASE_7_COMPLETE_EXECUTION_CONTRACT: <path>` — but **a legacy run with no `risk_vectors[]` skips the sidecar entirely**, so establish which case you are in before calling its absence a bug. (c) the **wiki candidate** under `knowledge/raw/qa-plan-orchestrator/<KEY>/`, via `wikiInjectionHook`. Reads `coverage_spine.json` AND `objects_to_create.json`. Also writes `finalization_record_<KEY>.md` and `final_plan_summary_<KEY>.md`. | Are **all three** on the page, or only the plan? The sidecar and the wiki candidate are the two most likely to be produced and never shown. Note phase 7 **skips the wiki compile by default** when the article already covers the raw content, logging `article_already_current:` — that is deliberate (it stops the run feeding its own prior output back into the next run's retrieval), and `--force-wiki-compile` overrides it. A skipped compile must still be legible as "skipped, because current", not as nothing. And: does the page connect the final plan back to the spine it is supposed to cover? |

The pre-dispatch licence is intentionally conservative. A read-only replay over the immutable
BCIN-8194 phase-4a artifact (`20260731T052706Z-a69402a8`) found 20 similar-title pairs in 15
groups, but zero licence-eligible pairs; the old flow paid for 15 agents, 13 of which answered
`keep-separate`, while two removed three candidates under looser model judgment. A second-feature
benchmark over the committed BCIN-8337 plan snapshot found two similar-title groups and zero
licence-eligible groups (that legacy fixture has no `Iterates:` declarations). The cost tradeoff is
deliberate: dispatch savings are real, while widening the mechanical filter would reintroduce
cross-surface or divergent-expected-result merges that the licence forbids.

## Legacy vs exhaustive — what the two arms are measuring

**What the flag changes.** Legacy runs `4a → 4b → 4.5 → 5a → 5b → 6` with a priority-budget
directive telling 4a to state a behavior ONCE. Exhaustive removes that directive, has 4a draft one
candidate per spine value per ledger row (sharded into parallel agents), inserts phase 4c to merge
same-behavior candidates mechanically under an audit, and demotes the priority budget to
post-compress telemetry (`task.priority_budget_diagnostic`). The 9-lens coverage-completeness audit
becomes always-blocking. Full rationale in
[`docs/adr/0021-generate-all-then-compress-pipeline-inversion.md`](../../adr/0021-generate-all-then-compress-pipeline-inversion.md).

**Why exhaustive is expected to be better**, in the ADR's own words: under the budget, recall was
"a function of how conservatively a subagent drafted, not of the spine". On multi-value dimensions
the budget collapsed per-value coverage into single prose scenarios — the ADR records the loss as
**54 `Applies to:` lines, zero `Iterates:` lines, ~28 golden leaves lost**. The `Iterates:` line is
the per-value coverage carrier, so zero of them means every value on a dimension folded into one
untested prose sentence.

**What the evidence on disk actually is, stated honestly.** Exhaustive has run **once, ever** —
BCIN-8337 `20260712T024642Z-52d8abcd`, which is the only run in `output/` carrying the stamp and
the only one that produced a phase-4c audit sidecar. Its plan has 77 scenarios / 48 `Iterates:` /
77 `Applies to:`; the sibling `-r2` directory has 56 / 0 / 54. Their `###` fixture/Common Setup
heading counts are 28 and 9 respectively; those headings are not scenario counts. **But `-r2`
shares the same `started_at` and `run_key`, so it is a round of the same run,
not an independent legacy arm.** Treat it as corroboration that the cited artifact is real, not as
a controlled comparison. There is no clean same-feature A/B on disk.

**All four BCIN-8194 runs are `legacy`**, including the finalized 2026-07-28 pilot.

**The operator's call: run BOTH arms on today's code** — Arm A exhaustive, Arm B legacy — rather
than comparing against the 2026-07-28 plan. That is the right call for the reason the previous
draft of this file got wrong: comparing today's exhaustive against a legacy plan from before Stages
1–6 merged would confound the flag with six stages of change. Two arms on one codebase removes that
confound, and `--reuse-evidence-from` on Arm B removes most of the evidence variance too.

**The one limitation to record with the results, not to argue about.** Two arms give no noise
floor: these agents are nondeterministic, so a difference between Arm A and Arm B is the flag
effect PLUS run-to-run variance, with no way to separate them. A third arm (exhaustive, run twice)
would give the floor at another ~6.4 hours. **Treat a large, directional difference as signal — a
small one as unresolved**, and say which you found rather than reporting a number as though it were
attributable. If the counts land close together, the honest conclusion is "this comparison could
not tell them apart", not "the flag makes no difference".

### What to compare, and how

Measure both final plans mechanically first — these are the ADR's own terms, so they are the
numbers the design predicts will move:

```bash
for f in output/qa-plan-orchestrator/BCIN-8194/runs/<ARM>/qa_plan_final.md; do
  printf "%s  scen=%s h3=%s Iterates=%s AppliesTo=%s bytes=%s\n" "$f" \
    "$(grep -cE '^[[:space:]]*\* <P[0-9]' "$f")" "$(grep -c '^### ' "$f")" \
    "$(grep -c 'Iterates:' "$f")" "$(grep -c 'Applies to:' "$f")" "$(wc -c < "$f")"
done
```

For reference, the only exhaustive run that has ever existed (BCIN-8337) scored
**77 scenarios / 48 `Iterates:` / 77 `Applies to:`** against its sibling round's
**56 / 0 / 54**. The separate `###` fixture/Common Setup heading counts were **28 vs 9**.
`Iterates:` is the number that matters most: it is the per-value coverage carrier, and zero of it
means every value on a dimension folded into one prose sentence.

Then, beyond the counts:

- **Per-value coverage.** Does each arm's plan actually cover every spine value? `validateSpineCoverage`
  proves this per value on the exhaustive path; check whether the legacy arm's plan can make the
  same claim.
- **Arm A only — the phase-4c audit sidecar**,
  `context/coverage_preservation_audit_phase4c_r<round>.json`: one row per merged candidate, naming
  the survivor. This is the entire "nothing was dropped, only merged" claim.
- **Arm A only — `task.priority_budget_diagnostic`**: `{candidate_count, compressed_count, band,
  budget, formula}`. The pre- and post-compress counts say how much 4c actually merged.
- **Read a sample of scenarios side by side.** The counts cannot tell you whether an exhaustive
  plan's extra scenarios are real coverage or noise, and that judgment is the point of running
  two arms at all.

If a genuine three-arm design is wanted later, [`model-tier-ab.md`](model-tier-ab.md) already has
one, built for the same nondeterminism problem.

## Retrieval quality — the one place to go beyond eyeballing

Two phases retrieve from the same wiki corpus, and neither has ever been scored. Both expose
enough to score them, and this run is the chance.

**Phase 0 — wiki retrieval.** `retrieveWikiKnowledge` calls `loadRelevantKnowledge` with
`limit: 5, excludeType: 'cross_functional'`, writes `context/wiki_knowledge_<KEY>.md`, and records
into `run.json`:

- `wiki_query_texts` — **this is phase 0's "raw prompt"**: the query that drove retrieval. Check it
  is present and that it is more than the bare Jira key. It is built from the enriched feature
  summary and confluence page title, so a failed enrichment quietly degrades it.
- `wiki_knowledge_matches[]` — `{ slug, score, matchedTerms }` per article. Added because the slug
  list alone made a bad retrieval unfalsifiable: it could not distinguish an article that dominated
  the ranking from one that scraped in on a single incidental token. **`score: null` means the
  retriever supplied none — never read it as zero.**
- the step `wiki_knowledge_retrieval`, whose status is `ok`, `skipped` (`no_matches`, deliberately
  not `failed` — an empty catalog hit is a fact about the corpus, and `failed` would libel every
  net-new feature) or `failed`.

**Phase 4.5 — XF reservoir retrieval.** `loadFeatureContextBundle` builds the auditor's
`feature_context_bundle` from the phase-4b draft, the coverage ledger, any prior `xf_audit.json`,
`source_family_analysis_<KEY>.md`, and the Jira summary/description/labels/components — then writes
`xf_feature_keyword_bag.json` for exactly this inspection. `resolveXfReservoir` records
`reservoir_status` as `ok` | `empty` | `failed`, and on failure a `source` of `retrieve_threw` or
`retrieval_returned_unavailable`.

**What to judge, for each:** open the keyword bag / query texts, then the retrieved slugs with
their scores and matched terms, and answer — *did it retrieve the articles a human would have
picked for this feature, and are the ones it ranked highest actually the relevant ones?* A
retrieval that returns five articles on one incidental shared token is a `status: ok` that is
worthless, and nothing today distinguishes it from a good one.

**If the answer is "we cannot tell from what is recorded", that is the finding**, and the fix is to
extend the retrieval tests to score relevance rather than merely assert the pipe is connected —
`lib/wiki-retrieval.mjs` for phase 0, `xfAudit/resolveXfReservoir.mjs` for 4.5. Note phase 3 is
gated on dispositioning exactly the slugs phase 0 retrieved, so a bad phase-0 retrieval is not
cosmetic — it sets phase 3's agenda.

**Do not build that scoring mid-run.** Record what the run shows; extend the tests afterwards.

## Five things that will look like bugs and are not

1. **The page scrolls sideways** (Gotcha 5). Pre-existing, and it is the "Run record" card, not the
   tables — A/B'd against an unmodified instance.
2. **A declared INPUT that is absent is not a violation; a declared OUTPUT that is absent is**
   (Gotcha 19). Shared reads were declared optional on purpose.
3. **`touched_by` counts optional reads too** (Gotcha 20). A high touch count is not proof of a
   requirement; `declared` on the entry is what marks one.
4. **An old run re-reported shows OLD numbers** (Gotcha 21). This is why the eyeball must be done
   against a LIVE run.
5. **A missing phase-7 sidecar on a legacy run, and a skipped phase-7 wiki compile**, are both
   documented behavior — check which case you are in before filing either.

## What to record

Per phase, one line per check: **PASS / FINDING**, and for a finding, what the operator saw and
what they expected. A finding is anything a reader of the page would get wrong — a missing
artifact, an unclickable row, a heading that misdescribes what is under it, or a phase whose
reasoning cannot be reconstructed.

Group findings by owner, because the three classes have different ones:

- **declaration** (the phase does not say what it did) → `scripts/lib/cli/phaseDeclaredIo.mjs` and
  its two feeder modules;
- **rendering** (it says it, the page does not show it) → `lib/run-trace/dashboard/viewModel.mjs`
  and `tools/run-dashboard/static/dashboard.html`;
- **explanation** (both correct, a reader still cannot follow it) → the phase's own artifact
  requirements under `scripts/lib/promptDrafting/`.

**Do not fix anything mid-run.** The pre-run finding batch above is the only repair window. Once
the fresh Arm A starts, a code change halfway through invalidates every phase already eyeballed.
Collect any new findings, finish or stop the arm honestly, then fix in a separate pass.

## Verification and filing

Any fix that follows must pass the scoped gate (~70s):

```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/spine/ skills/qa-plan-orchestrator/scripts/test/skillGovernance/ && npm run ratchet:qpo && npm run ratchet:trace
```

Dashboard changes additionally need `npx vitest run tools/run-dashboard/ lib/run-trace/`. Check
`ps aux | grep -c "[v]itest"` before believing any subprocess failure — Gotcha 28.

Update the "Remaining (ordered)" section of
`docs/handoffs/2026-07-30-bcin-8194-annotation-fixes.md` with the per-phase verdicts, the 1.6 / 3.7
/ 3.9 outcomes, and what you could not check. Add a new ledger part rather than rewriting the
2026-07-31 evidence. **Do not delete the worktree.**
