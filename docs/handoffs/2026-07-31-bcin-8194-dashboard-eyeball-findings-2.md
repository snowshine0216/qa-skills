# BCIN-8194 dashboard eyeball — consolidated findings and next stage (part 2)

> **Entry points:** [part 0](2026-07-31-bcin-8194-dashboard-eyeball-findings-0.md) records
> preconditions and phases 0–4a. [Part 1](2026-07-31-bcin-8194-dashboard-eyeball-findings-1.md)
> records phase 4c and its retained phase-4a/design-vocabulary findings. This final part records
> phases 4b–7, consolidates every finding, and replaces the original “run Arm B next” sequence.

**Audit date:** 2026-07-31

**Feature:** BCIN-8194

**Brief:** [dashboard-eyeball.md](../prompts/bcin-8194-annotation-fixes/dashboard-eyeball.md)

**Worktree:** `.claude/worktrees/qa-orchestrator-wiki-phase7-e15f15` — keep it

## Run identities and terminal status

| Arm | Mode | Run id | Terminal status |
|---|---|---|---|
| A | exhaustive, live evidence, `--as-of 2026-07-19`, `--dry-run` | `20260731T052706Z-a69402a8` | **blocked before Phase 7 promotion** |
| B | legacy, reuse from Arm A, same cutoff | — | **deliberately not started** |

Arm A completed phases 0–6. Phase 7 refused promotion because the P1
`history-list-platform-support` dimension puts independently evidenced `Library` and `Workstation`
values in the same `platform-coverage` class as two representatives, without shared-path/common-
oracle collapse evidence and without promoting one value. That refusal is correct. The run has no
`qa_plan_final.md`, no execution contract, no wiki-finalization result, and `finalized_at: null`.

Arm B was not started. The brief requires Arm A to finalize first, and the CLI refuses a fresh run
while an unfinalized run exists. The operator decision after this audit is:

1. fix the complete finding set;
2. run a **fresh Arm A** on the fixed code and require clean Phase 7 finalization;
3. only then run Arm B reusing evidence from that new Arm A;
4. compare the two new final plans.

The current Arm A remains evidence of the defects. Do not mutate it into the post-fix baseline.

Dashboard:
`http://127.0.0.1:4320/#qa-plan-orchestrator/BCIN-8194/20260731T052706Z-a69402a8`

## Four-check completion ledger

Legend: **D** declared inputs visible/correct; **P** raw prompt/invocation recoverable; **O**
outputs present/readable; **R** reasoning/use reconstructable.

| Phase | D | P | O | R | Result |
|---|---:|---:|---:|---:|---|
| 0 | PASS | PASS | FINDING | FINDING | Retrieval ran, but multiple material outputs are undeclared; step detail is reduced to tallies. |
| 0.5 | FINDING | PASS | FINDING | FINDING | Halt and provisional decision disappear from the dashboard; flag values are hidden. |
| 1 | PASS | PASS | PASS | FINDING | Evidence is readable, but request-key mining, cutoff semantics, Figma guidance, and retained-key dispatch have defects. |
| 2 | PASS | n/a | PASS | PASS | Artifact index is present and readable. |
| 2.5 | PASS | PASS | FINDING | FINDING | Collapse halt is legible, but rejection/repair paths and taxonomy validation are defective. |
| 3 | PASS | PASS | PASS | PASS | Ledger, prior-knowledge, and risk gates pass; analog-gate extraction advisory remains. |
| 4a | PASS | PASS | FINDING | FINDING | Six-shard coverage is recoverable, but manifest naming, usage, prompt depth, retry scope, and vocabulary extraction are defective. |
| 4c | PASS | PASS | FINDING | FINDING | 122→119 is reconstructable only off-card; manifest data loss is the highest-severity finding. |
| 4b | PASS | PASS | FINDING | PASS | Regrouping preserves the 119 compressed scenarios, but the actual 166 KB draft is undeclared. |
| 4.5 | PASS | PASS | FINDING | FINDING | All 20 verdicts exist; retrieval is low quality and the success/status/output contracts are incomplete. |
| 5a | PASS | PASS | FINDING | FINDING | Final validation passes, but four reviewer cycles and three refactors cannot be reconstructed as formal rounds. |
| 5b | PASS | PASS | FINDING | PASS | All 17 checkpoints pass; checkpoint artifacts and the Phase 5b draft are undeclared and latest-draft lineage is wrong. |
| 6 | PASS | PASS | FINDING | FINDING | 136 scenarios preserved and E2E 5→3 is sound; quality artifacts and 16 advisories are hidden. |
| 7 | PASS | n/a | PASS | FINDING | Promotion refusal is correct, but no halt document or persisted blocking state explains it. |

## Later-phase evidence

### Phase 4b

- Input lineage correctly points to the Phase 4c draft and coverage spine.
- `drafts/qa_plan_phase4b_r1.md` is 166,438 bytes and preserves all compressed source scenarios,
  `Applies to:`, `Iterates:`, and Common Setup.
- The card declares only the 864-byte `phase4b_output_r1.md`. The transformed draft is globally
  discoverable but is absent from Phase 4b outputs.
- Twelve validators pass. The phase is semantically reconstructable despite the declaration gap.

### Phase 4.5

- Reservoir size: 20. Verdicts: 19 `SKIPPED`, 1 `ALREADY_COVERED`, 0 `APPLIED`.
- The sole covered pattern is dependent-field state preservation when Email Notification is
  toggled off and on. The other 19 are largely unrelated editor/grid/object-browser patterns.
- `xf_feature_keyword_bag.json` alphabetically sorts then truncates to 400 terms. The retained bag
  ends around `environment`, dropping later-alphabet feature terms such as `snapshot`,
  `subscription`, and `notification`. Every retrieved item therefore scored 1 on generic words.
- A successful non-empty `xf_audit.json` omits the promised `reservoir_status: "ok"`.
- The card declares no outputs. It attributes only `xf_audit.json` as the subagent write; the
  keyword bag, summary, invariants, and transformed draft are absent from phase lineage.

### Phase 5a

- Four persisted reviewer cycles were needed. Validation failure counts were 13, then 19, then 1,
  before the final pass with all 16 gates green.
- The accepted plan has 136 scenarios. It maps AC1–AC8, directly covers all 26 risks, resolves all
  180 duplicate candidates, grounds Dossier and mixed server-version preflights, and retains 178
  internal-vocabulary assertions.
- Every reviewer cycle is still `attempt: 1`, `phase5a_round: 1`, with the same output path.
  Dashboard chronology can only be inferred from timestamps.
- Three `qa-refactor` rounds have no LLM trace or cost event. `run.json.refactor_completed_at`
  remains null.
- `review_notes`, `review_delta`, the draft, and the preservation sidecar were overwritten in
  place. Only rejected completion stubs and refactor summaries survive, so exact round drafts are
  unrecoverable.
- The card declares only the small reviewer completion file; the artifacts carrying the actual
  findings, changes, and preservation proof are undeclared.

### Phase 5b

- Checkpoints 1–17 and `supporting_context_and_gap_readiness` pass. Deployment preflight,
  provisional Figma, and generic NFR expectations have terminal advisory dispositions.
- The checkpoint audit, checkpoint delta, and `qa_plan_phase5b_r1.md` exist but are undeclared.
- The Phase 5b draft is byte-identical to the Phase 5a draft, as expected for `accept`.
- `postValidatePhase5b.mjs` stamps `latest_draft_phase: phase5b` while retaining the populated
  Phase 5a path. Phase 6 consequently declares and reads `qa_plan_phase5a_r1.md`, not the Phase 5b
  artifact.

### Phase 6

- Scenario count remains 136. EndToEnd falls 5→3; Core Functional Flows rises 48→50.
- Two unchanged scenarios move layers: the plain-email suppression no-op and repeated save/reload
  persistence. Titles, bodies, risk refs, `Applies to:`, and `Iterates:` are preserved.
- All 16 validators pass.
- `quality_delta_BCIN-8194.md`, the Phase 6 draft, and the Phase 6 preservation sidecar are absent
  from declared outputs and artifact lookup. Only `phase6_output_r1.md` is declared.
- `run.json` carries 16 advisories: one journey-type advisory and 15 identifier-shaped tokens
  misread as undeclared fixtures. The completion output mentions only the journey advisory, so a
  pass-only dashboard hides material diagnostics.

### Phase 7

- `coverage_spine.json` records `Library` and `Workstation` as `role: representative` in the same
  P1 `platform-coverage` class. The values have different authoring routes and distinct evidence;
  the spine itself says no WebStation parity evidence exists.
- `valueEquivalence.mjs::classPlan` correctly refuses unresolved P0/P1 equivalence.
- The trace declares `qa_plan_final.md` and records it absent, which is accurate.
- No `halt_phase7.md` is written. `task.json` remains `current_phase:
  phase_6_quality_refactor`, `overall_status: in_progress`; `run.json.blocking_issues` is empty.
  A state-only consumer concludes the run is merely paused after Phase 6 rather than blocked in
  Phase 7.

## Retrieval-quality verdicts

| Lane | Verdict | Evidence |
|---|---|---|
| Phase 0 wiki | **FINDING** | 3/5 articles match only stopwords; two are relevant; one relevant item is this feature’s prior output (self-citation). |
| Phase 1 Jira/Confluence/GitHub | **MIXED** | Confluence fidelity and raw diff capture pass; key mining and retained-key dispatch are defective. |
| Phase 4.5 XF | **FINDING** | 19/20 patterns irrelevant; alphabetical truncation drops the feature’s decisive terms; all scores are 1. |
| Downstream handling | **PASS** | Phase 3 explicitly dismisses irrelevant wiki items, and Phase 4.5 injects nothing irrelevant. |

## Backtest verdicts

- The cutoff excludes exactly `BCIN-9138`, `BCIN-9165`, and `DOC-832`; no excluded change leaks
  into the found set.
- Recall is 18/19 only because the fixture incorrectly retained `PR-24100`, which is reachable
  through post-cutoff non-tree defect `BCIN-9168`. The run is correct; the fixture derivation is
  incomplete.
- Key creation dates are not enough: post-cutoff edits/comments on retained keys and code-adjacency
  associations remain look-ahead channels.
- Both future arms must keep `--as-of 2026-07-19`; Arm B must receive it explicitly even when it
  reuses evidence.

## Collapse-decision evidence

The run produced two additional working-tree decision records:

| Key | Verdict | Rationale |
|---|---|---|
| `subscription-delivery-type-selector-options:unaffected-sibling-delivery-option` | reject | **no rationale supplied** |
| `subscription-list-filter-options:unaffected-filter-sibling` | accept | **no rationale supplied** |

Their draft knowledge articles carry the same evidence state. No rationale is inferred here.
Phase 4c proves the decisions propagated correctly: the reject is honored four times; the accept
is applied once with its full-array-order condition preserved.

## Exhaustive-versus-legacy comparison

No valid A/B comparison exists yet.

| Measurement | Arm A current evidence | Arm B |
|---|---:|---:|
| Phase 4a candidates | 122 | not run |
| Phase 4c compressed | 119 | expected explicit skip, not run |
| Actual merges | 2 groups / 3 removed scenarios | not run |
| Phase 4b executable scenarios | 135 | not run |
| Accepted Phase 5a / Phase 6 scenarios | 136 | not run |
| Final-plan bytes / Iterates / Applies | unavailable; Phase 7 blocked | not run |

Use only `grep -cE '^[[:space:]]*\* <P[0-9]'` for scenario count. `grep -c '^### '` counts
fixtures and Common Setup headings and must not be used.

## Consolidated findings

Severity meanings: **S0** data loss or invalid baseline; **S1** blocks finalization or makes a
material provenance claim false; **S2** hides/warps important evidence; **S3** cost, explanation,
or cosmetic debt.

| ID | Sev | Owner | Finding | Smallest plausible fix seam |
|---|---:|---|---|---|
| 4c-a | S0 | declaration | Fan-out hardcodes `.orch-phase1-manifest.json`; Phase 4c overwrites Phase 1’s manifest. | `scripts/lib/spawnAgents.mjs::runAgents` default manifest path; parameterize by phase and add collision test. |
| 7-a | S1 | explanation/model | Phase 7 cannot finalize because two independent representatives share one unresolved P1 class. | Phase 2.5 resolver prompt/normalizer: promote Workstation with grounded R1/R3 evidence or emit singleton classes. |
| 7-b | S1 | rendering/state | Phase 7 failure writes no halt document or blocking state; task remains at Phase 6. | Phase 7 catch path: persist failed/halted state, `blocking_issues`, and `halt_phase7.md`; prefer newest terminal trace in dashboard. |
| 2.5-c | S1 | explanation | A recorded `reject` is not fed back to the resolver, so the documented re-resolve remedy loops. | Inject exact collapse-map decisions into the resolver prompt before re-dispatch. |
| 2.5-e | S1 | validation | Taxonomy dispositions use human headings but validation compares raw headings to canonical ids. | Normalize both sides in `spineTaxonomyCoverage.mjs::taxonomyErrors`. |
| 1-b | S1 | model | `--as-of` filters keys, not post-cutoff edits/comments on retained keys. | Timestamp-filter mutable Jira fields/comments and record retained post-cutoff content explicitly. |
| 3.7-a | S1 | model/fixture | Code-adjacency defects outside the Jira tree evade cutoff derivation; fixture wrongly expects PR-24100. | Add provenance/key creation cutoff to adjacency associations; regenerate fixture from structured provenance. |
| 5a-a | S1 | declaration/trace | All review cycles reuse attempt/round 1 and overwrite draft, notes, delta, and sidecar. | Persist monotonically numbered review/refactor rounds and immutable per-round paths. |
| 5a-b | S1 | trace | Manual `qa-refactor` calls bypass trace/cost records. | Make Phase 5a/5b a scripted reviewer→refactor state machine using trace-aware `runSingleAgent`. |
| 5b-a | S1 | state | Phase 5b stamps its phase but retains the Phase 5a draft path. | `postValidatePhase5b.mjs`: prefer `draftPath` unless reconciliation actually rewrites another path. |
| 0.5-a | S2 | rendering | UX halt has no failed step, halt document, or dashboard history. | Route UX halt through the standard halt/validation artifact path. |
| 0.5-b | S2 | declaration/rendering | Fired provisional state is invisible; the flag’s presence is mistaken for its use. | Record a provisional decision step and render `task.provisional`. |
| 0.5-c | S2 | rendering | Flag names render without values; the cutoff date is buried in env text. | Preserve/redact structured flag values in the run summary. |
| 0-a | S2 | declaration | Wiki, runtime setup, request fulfillment, evidence state, and support request outputs are undeclared. | Extend Phase 0 declared outputs in `phaseDeclaredIo.mjs`. |
| 0-b | S2 | retrieval | Stopwords dominate wiki ranking and self-citation remains eligible. | Stopword-filter/scored retrieval plus same-feature prior-output penalty. |
| 0-c | S2 | rendering | Failed step count can rise while step name/detail remains absent. | Carry and render failed `steps_by_path`, not only stage failures. |
| 1-a | S2 | input parsing | Request miner treats a run-directory timestamp fragment as Jira key `T011413Z-6`. | Mine keys only from explicit Jira syntax/URLs or reject timestamp-shaped matches. |
| 1-c | S2 | documentation | Brief says provisional Phase 1 reads prior-run frames; the agent contract forbids it. | Align the brief and Figma ingestion/provenance contract; do not promise unsupported reuse. |
| 1-d | S2 | declaration | GitHub dispatch names excluded keys but not retained keys and races the sibling Jira output. | Resolve and embed the full retained key set before dispatch; sequence or precompute. |
| 2.5-b | S2 | model | Ask-once collapse identity depends on unstable resolver dimension/class names. | Add stable semantic collapse ids or an alias/migration layer. |
| 2.5-d | S2 | declaration | Invalid-spine validation writes no feedback/round/halt artifacts. | Route Phase 2.5 validation failures through the existing repair protocol. |
| 4a-c | S2 | validation | Whole-document unanchored label regex lets one shard invalidate every shard. | Validate fragments independently and anchor checks to executable lines. |
| 4a-e | S2 | cost | Repair manifest re-dispatches all shards, including valid persisted shards. | Emit only missing/rejected shard requests. |
| 4a-f | S2 | prompt | Required scenario/action/outcome indentation is unstated. | Add exact 0/4/8/12/16-space grammar to Phase 4a prompt and run real validator preflight. |
| 4a-g | S2 | parser/prompt | Flush-left Common Setup steps terminate setup and become empty subcategories. | State/setup-indent contract and reject flush-left setup bullets locally. |
| 4a-h | S2 | validation | Design vocabulary includes fence tags, filenames, and generic prose. | Extract identifiers only from structured design-contract fields; exclude artifact metadata/fence tags. |
| 4c-c | S2 | declaration | Excellent preservation audit is undeclared and absent from Phase 4c card. | Declare conditional Phase 4c preservation sidecar. |
| 4c-d | S2 | rendering | `priority_budget_diagnostic` is present in task state but absent from dashboard. | Expose candidate/compressed/budget/formula in phase/run view model. |
| 4b-a | S2 | declaration | Phase 4b declares only completion stub, not transformed draft. | Separate cached spawn output from declared phase outputs; include output draft. |
| 4.5-a | S2 | retrieval | Alphabetical 400-token truncation drops `snapshot`/`subscription`/`notification`. | Rank terms by source importance/frequency before capping in `featureKeywordBag.mjs`. |
| 4.5-b | S2 | contract | Successful non-empty audit omits `reservoir_status: ok`. | Normalize success status in `resolveXfReservoir.mjs`/finalizer. |
| 4.5-c | S2 | declaration | Keyword bag, summary, invariants, and transformed draft are undeclared. | Add Phase 4.5 declared output resolver separate from cached subagent output. |
| 5a-c | S2 | declaration | Review notes/delta/draft/preservation sidecar are undeclared. | Phase-specific declared-output list; do not broaden cached-output archival list. |
| 5b-b | S2 | declaration | Checkpoint audit/delta and Phase 5b draft are undeclared. | Extend Phase 5b declared outputs. |
| 6-a | S2 | declaration | Phase 6 draft, quality delta, and sidecar are absent from lineage/artifact lookup. | Extend declared outputs and refresh artifact lookup after validation. |
| 6-b | S2 | rendering | Sixteen Phase 6 advisories are hidden by pass-only completion. | Render `run.advisories` with gate results; preserve advisory categories. |
| 2.5-a | S3 | evidence quality | Resolver claimed File/FTP shared path; the cited diff proves separate privilege paths. | Require quoted mechanism evidence before proposing collapse. |
| 3-a | S3 | explanation | Analog-gate extractor cannot consume the Jira artifact shape another reader accepts. | Align `extractAnalogGateCandidates` with Linked Key Inventory schema. |
| 4a-a | S3 | naming | Phase 4a fan-out manifest is named for Phase 1. | Same parameterized fan-out manifest fix as 4c-a. |
| 4a-b | S3 | telemetry | Fragment cannot contain `## Usage`; per-shard cost is unreconciled. | Carry structured usage beside fragment output, not inside plan markdown. |
| 4a-d | PASS | explanation | Phase 4a repair protocol works and localizes missing Phase 2.5 wiring. | Preserve as positive control. |
| 4c-b | S3 | cost/design | Fifteen compression calls remove only three of 122 scenarios; 17 similarity hints remain. | Align grouping score with merge licence; measure on another single-surface feature before redesign. |
| 3.9-a | S3 | rendering | Raw patch is readable, but `x-content-type-options` is emitted twice. | Deduplicate header write in artifact response path. |
| M-1 | S2 | methodology | Original comparison used `^### `, which counts fixtures/setup, not scenarios. | Keep corrected priority-bullet regex in prompt, tests, and future reports. |

## Findings grouped by owner

- **Declaration / trace:** 4c-a, 0-a, 0.5-b, 1-d, 2.5-d, 4a-a, 4a-b, 4c-c, 4b-a,
  4.5-c, 5a-a, 5a-b, 5a-c, 5b-b, 6-a.
- **Rendering / state:** 7-b, 0-c, 0.5-a, 0.5-b, 0.5-c, 3.9-a, 4c-d, 6-b.
- **Explanation / prompts / model:** 7-a, 0-b, 1-a, 1-b, 1-c, 2.5-a, 2.5-b, 2.5-c,
  3.7-a, 3-a, 4a-c, 4a-e, 4a-f, 4a-g, 4a-h, 4c-b, 4.5-a, 4.5-b, 5b-a, M-1.

## Ordered fix plan and dependencies

1. **Protect evidence first:** fix fan-out manifest naming/collision (4c-a/4a-a) and add a
   two-fan-out same-directory regression test.
2. **Make repair loops immutable and traceable:** fix Phase 5a/5b round numbering, immutable
   artifacts, traced refactors, and Phase 5b latest-draft path.
3. **Repair the Phase 2.5→7 coverage model:** inject rejected decisions, normalize taxonomy ids,
   require grounded collapse evidence, and make independently evidenced cross-surface values
   promotions/singletons. Add a regression that the current BCIN-8194 Library/Workstation class
   finalizes without inventing parity.
4. **Persist all halt/failure states:** Phase 0.5, Phase 2.5, and Phase 7 must write halt documents,
   failed steps, round feedback, and blocking state before returning.
5. **Complete declared-output contracts:** phases 0, 4c, 4b, 4.5, 5a, 5b, and 6. Keep cached
   subagent-output resolution separate from declared phase outputs.
6. **Fix dashboard truthfulness:** failed-step details, provisional state, flag values,
   priority-budget diagnostic, advisories, and terminal-trace precedence.
7. **Fix retrieval/input quality:** explicit Jira-key mining, full retained key dispatch,
   stopword/self-citation controls, ranked XF term cap, and unconditional reservoir status.
8. **Fix drafting contracts and cost telemetry:** Phase 4a indentation/setup grammar, scoped retry,
   structured fragment usage, structured design vocabulary, and grouping/licence alignment.
9. **Fix backtest semantics/fixtures:** timestamp mutable evidence, carry structured provenance for
   adjacency associations, and then regenerate the backtest golden.
10. **Run scoped gates, full `npm test`, ratchets, and dashboard tests.**
11. **Run a fresh exhaustive Arm A.** Require phases 0–7 to finalize and all four dashboard checks
    to pass. Do not reuse or repair the blocked run.
12. **Only after that, run Arm B** with reuse from the new Arm A and the same cutoff, then perform
    the mechanical and manual comparison.

## Checks not completed

- Phase 7 final outputs: blocked before promotion, so no final plan, execution contract, wiki
  candidate/current skip, finalization record, or final summary could be reviewed.
- Arm B phase 4a/4c/4b/7: not run by explicit sequencing decision.
- Exhaustive-versus-legacy final-plan comparison: impossible without two finalized plans.
- Stage 5 model-tier EYE check 5.6: still an independent cost/quality decision.

## Next-session start

Start with the self-contained
[fix prompt](../prompts/bcin-8194-annotation-fixes/fix-dashboard-eyeball-findings.md) and implement
the ordered plan with TDD. Do not resume Arm A and do not start Arm B until the fixes are merged.
After fixes, create a fresh Arm A using the same request, Figma URL, provisional escape hatch,
cutoff, and dry-run flag; the exact command remains in the updated brief.
