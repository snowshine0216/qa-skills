# The e2e run, watched — every phase's inputs, artifacts and reasoning, checked on the dashboard

Paste the block below as a session brief. It is self-contained.

**Model:** Opus. **The operator drives this one** — the agent runs each phase and prepares the
check, the human looks at the screen and rules. See "Why a person has to look"; this is not
delegable in its current form.

**This is the only end-to-end run left, and it closes four things at once:** EYE checks **1.6**
(dashboard appearance with real artifacts), **3.9** (a raw `.patch` renders readably), **3.7** (the
recall re-run against the golden change set) and the phase-by-phase eyeball itself. Those three
checks used to live in [`eye-checks.md`](eye-checks.md) Phase 2; they are here now, because they
are answered *during* the run, phase by phase, not by one look afterwards.

**Runs before [`model-tier-ab.md`](model-tier-ab.md).** Scoring two model arms on a page that
misreports what each arm consumed would measure the page, not the models.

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

## Budget, and the approval this needs

Measured from the 2026-07-28 run: **~6.4 hours wall clock, ~270k tokens, and 5 of its 14 stage
attempts errored and needed intervention.** Add the pauses. **This is not an unattended run.**
Confirm the feature and the flags with the operator before starting.

## How to start the run

**The "prompt" you give it is `--request-file`.** That is the operator's VERBATIM request — the
words actually typed, not a paraphrase, not a reconstruction. SKILL.md says *always pass this*: it
lands in `task.raw_user_request_text` and in `run.json`'s `operator_request` beside its `sha256`,
and the dashboard reads it from there. **First capture wins** — a later invocation cannot replace
it — so write it before the run starts, not after. Omitting it is not an error; the run simply
records that no prompt was captured, which is itself one of the things this eyeball checks.

Write the request to a file, e.g. `output/.requests/<KEY>-eyeball.md`:

```
Generate a QA test plan for <KEY>. <the operator's own words about scope, surfaces,
what they care about, anything they already know is risky>.
```

Then:

```bash
export FQPO_EXHAUSTIVE_DRAFT=1
bash skills/qa-plan-orchestrator/scripts/run.sh <KEY> \
  --request-file output/.requests/<KEY>-eyeball.md \
  --confluence-url <design-page-url> \
  --figma-url <figma-url> \
  --feature-type "<feature_type=... legacy_reference=... capability_applicability=...>"
```

Four flags need a decision before you start, and three of them halt the run if you guess:

- **`--confluence-url`** or **`--no-design`** — phase 0 halts with `HALT_DESIGN_LINK_UNCONFIRMED`
  (exit 7) with neither. `--no-design` is an operator decision no agent may make.
- **`--feature-type`** — phase 2.5 halts (exit 5) and asks once. Persisted to
  `references/parity-map/<KEY>.json` forever.
- **`--figma-url`** — omit it and phase 0.5 skips; supply it and phase 0.5 gates. **Supply it**,
  because a skipped phase 0.5 is one of the specific things this eyeball inspects (below).
- **`FQPO_EXHAUSTIVE_DRAFT=1`** — see the phase-4c note below. **Set it**, or phase 4c does not run
  and this eyeball cannot check it.

Expect halts. **Exit 5 (feature type), 7 (design link) and 8 (collapse confirmation) are ask-once
gates, not failures** — answer them and `--resume`. A halt is itself worth eyeballing: the halt
document and the failed step should both be visible on the page, not only in the terminal.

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

**Check 3.7 is also answered here**, once, and it is one call: run `compareChangeSetRecall` between
this run's change set and
`scripts/test/evidence/fixtures/github_change_set_BCIN-8194.golden.json`. Fewer than the golden 21
is a regression; extras are not a failure (the pilot's own key expansion was incomplete by design).
This only applies if the run's feature IS BCIN-8194 — against any other feature, record 3.7 as
not applicable rather than inventing a comparison.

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
| 4c | `phase4c` compress | **Correction worth knowing: the default is `legacy`, NOT exhaustive.** `resolveExhaustiveDraft` requires `FQPO_EXHAUSTIVE_DRAFT === '1'`; `resolveDraftingMode` returns `legacy` for anything else; the flag is unset in `.env` and defaulted nowhere. The code comment says "until item 005 flips the default" — planned, not done. So 4c runs **only** if you exported the flag before phase 3 stamped the mode. `run.sh:464` warns and forces legacy if the flag is set but the stamp is missing. | With the flag set, 4c should run and this row is a normal check: are the merge decisions and the audit visible? **If you forgot the flag, do not treat the skip as a defect** — but do check that a phase which legitimately did not run says so, rather than rendering as an empty phase that reads like a failure. |
| 4b | `phase4b` top-category draft | Reads `coverage_spine.json`. | Is the regrouping visible as a transformation of 4a's (or 4c's) output, or does 4b look like it started from nothing? |
| 4.5 | `phase4_5` XF audit | Writes `xf_audit.json`, declared as a shared input for `phase5b` too. Also writes **`xf_feature_keyword_bag.json` at the run-dir root** — the operator-facing retrieval debug artifact. | See "Retrieval quality" below — phase 4.5 is the other half. Also: does the page show one verdict per reservoir pattern (APPLIED / ALREADY_COVERED / SKIPPED), or only that the audit ran? |
| 5a | `phase5a` review & refactor | Reads `coverage_spine.json` AND `xf_audit.json`. Writes `review_notes_<KEY>.md`, `review_delta_<KEY>.md`, `phase5a_round_feedback.md`. Often MULTIPLE attempts — the 2026-07-28 run had `phase5a::1` and `phase5a::2`. | With more than one attempt, can a reader tell the rounds apart and see what changed between them? Each attempt keeps its own invocation row for exactly this. |
| 5b | `phase5b` checkpoint refactor | Reads `xf_audit.json`. Writes `checkpoint_audit_<KEY>.md`, `checkpoint_delta_<KEY>.md`, `phase5b_round_feedback.md`. | Same as 5a. Are the checkpoints and their verdicts legible? |
| 6 | `phase6` quality refactor | Reads `coverage_spine.json`. Writes `quality_delta_<KEY>.md`. | Does the delta show what the layering pass changed, or only that it ran? |
| 7 | `phase7` finalization | **Three outputs, not one.** (a) `qa_plan_final.md`. (b) the **`qa_execution_contract.json` sidecar**, written atomically beside it and logged as `PHASE_7_COMPLETE_EXECUTION_CONTRACT: <path>` — but **a legacy run with no `risk_vectors[]` skips the sidecar entirely**, so establish which case you are in before calling its absence a bug. (c) the **wiki candidate** under `knowledge/raw/qa-plan-orchestrator/<KEY>/`, via `wikiInjectionHook`. Reads `coverage_spine.json` AND `objects_to_create.json`. Also writes `finalization_record_<KEY>.md` and `final_plan_summary_<KEY>.md`. | Are **all three** on the page, or only the plan? The sidecar and the wiki candidate are the two most likely to be produced and never shown. Note phase 7 **skips the wiki compile by default** when the article already covers the raw content, logging `article_already_current:` — that is deliberate (it stops the run feeding its own prior output back into the next run's retrieval), and `--force-wiki-compile` overrides it. A skipped compile must still be legible as "skipped, because current", not as nothing. And: does the page connect the final plan back to the spine it is supposed to cover? |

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

**Do not fix anything mid-run.** A code change halfway through invalidates every phase already
eyeballed, and the run costs six hours. Collect, then fix in one pass.

## Verification and filing

Any fix that follows must pass the scoped gate (~70s):

```bash
npx vitest run skills/qa-plan-orchestrator/scripts/test/spine/ skills/qa-plan-orchestrator/scripts/test/skillGovernance/ && npm run ratchet:qpo && npm run ratchet:trace
```

Dashboard changes additionally need `npx vitest run tools/run-dashboard/ lib/run-trace/`. Check
`ps aux | grep -c "[v]itest"` before believing any subprocess failure — Gotcha 28.

Update the "Remaining (ordered)" section of
`docs/handoffs/2026-07-30-bcin-8194-annotation-fixes.md` with the per-phase verdicts, the 1.6 / 3.7
/ 3.9 outcomes, and what you could not check. **Do not delete the worktree.**
