# Handoff — run-trace PILOT (instrumented BCIN-8194 re-run)

**Date:** 2026-07-28 (run executed 2026-07-27 11:19Z → 14:04Z)
**Plan:** [`plans/2026-07-26-run-trace-observability.md`](../../plans/2026-07-26-run-trace-observability.md) (revision 3), step PILOT
**Predecessors:** S0–S6 + S10, all merged. Run executed from the main checkout at `main` = `c2660320`
(includes S10 = PR #430 @ `9dc37936`).
**Status:** The pilot's four required outputs are all delivered. The run itself did **not** finalize —
it is parked mid-phase-5a on a structural deadlock that is itself the pilot's headline finding.

---

## Invocation

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
SPAWN_BRIDGE=orchestrator bash skills/qa-plan-orchestrator/scripts/run.sh BCIN-8194 \
  --feature-type "parity of MicroStrategy Web History List subscription"
```

**`SPAWN_BRIDGE` is not set in `.env`.** Auto-detect (`lib/spawn-bridge.mjs:16`) resolves
`claude CLI → codex → stub`, so an unset bridge silently spawns a *nested Claude CLI* instead of
native dispatch. Set explicitly per CLAUDE.md. The pilot brief's invocation omits it — **add it
before the backtest**, or five of the six runs measure a different dispatch path.

Run id minted: **`20260727T111947Z-b9510658`** (run_key `57112a8b-7f90-4271-a264-475e26389d02`).

---

## Output 4 — run boundary. **PASSED**, verified before anything else

| Check | Result |
|---|---|
| New run dir minted | `20260727T111947Z-b9510658` — a third dir, not a reuse |
| Prior `20260717T011413Z-6d796d22` | 213 files, `run.json` sha `b56cf53fc5e322c0` — **unchanged** |
| Prior `20260724T084616Z-bd9fc994` | 203 files, `run.json` sha `b7daf9c4723cc50e` — **unchanged** |
| Durable records | both sha256 byte-identical to the pre-run baseline |
| `latest` pointer | still `20260724T084616Z-bd9fc994` — finalize-only write held |
| Repo tree | `git status` byte-identical to the pre-run baseline; the run wrote nothing into git |

S0's boundary works. The nine hand-made backup directories are no longer needed.

*(Note: `runReportCli` later rewrote all three durable records — that is the report generator, not
the run. The run-boundary claim above was measured before any report was generated.)*

---

## Output 3 — THE ANSWER: which path produces the null `confluence_page_title`

**This run fired `no_seed_url`.** Not what the brief predicted.

```
phase0::1  confluence_page_title  [skipped]
  no_seed_url: task.seed_confluence_url is absent, so the fetcher was never called
```

That is **S4's sixth path — the one outside the fetcher**, and S4's handoff called it exactly right:
"five perfect fetcher records would still have rendered this as silence."

The cause is the invocation, not the code: the pilot command carries no `--confluence-url`, so the
freshly minted `task.json` has `seed_confluence_url: null`. `run.sh:188` maps
`--confluence-url` → `FQPO_SEED_CONFLUENCE_URL`; nothing else supplies it.

**The original 2026-07-24 run's null had a *different* cause — `missing_env`.** Measured directly
against that run's real seed URL, not inferred:

```
extractPageId("…/wiki/spaces/TPAC/pages/6479348189/…")  -> 6479348189
env present                                             -> {baseUrl:false, email:false, apiToken:false}
fetchConfluencePageTitleOutcome                         -> missing_env:
                                                           confluence credentials absent: baseUrl, email, apiToken
```

- `no_page_id` was **structurally impossible** — the seed is a full `/pages/<id>/` URL, not a tinyui
  link. The brief listed it as a likely candidate; it never could have fired.
- No `CONFLUENCE_BASE_URL` / `CONFLUENCE_EMAIL` / `CONFLUENCE_API_EMAIL` / `CONFLUENCE_API_TOKEN`
  key exists in `.env`, and nothing derives them from the `JIRA_*` keys. The sole consumer is
  `phase0/confluenceTitleEnrichment.mjs:97`.

Both outcomes render `status: "skipped"`. **This is S4 landmine 3 demonstrated on a real run:**
status alone is not the answer; the `reason`'s leading outcome code is.

**Consequence, and it is not cosmetic:** `wiki_query_texts` is `["BCIN-8194"]` — identical to the
original run — because *both* enrichments failed (`jira_feature_summary` also returned nothing).
Wiki retrieval is running on the Jira key alone, which is exactly the degraded query the enrichment
exists to prevent.

---

## Output 1 — the first real `run_report.json` and durable record

- `output/qa-plan-orchestrator/BCIN-8194/runs/20260727T111947Z-b9510658/run_report.json` — **67,099 bytes**
- `runs/qa-plan-orchestrator/BCIN-8194/20260727T111947Z-b9510658.json` — same content, durable

3.3× the ~20 KB of the two pre-instrumentation records, still well inside the plan's ~100 KB budget.

### Provenance (S0)

```
version_at_start   0.15.53.0
version_at_finalize null          (never finalized)
version_drifted    false          ← VERSION did not move during the run
git_sha            c2660320dd2a41871550ac654c2dc43248ce36fe
flags              []
fingerprint        fdaf65fa148d
```

**No `version_drifted` tag.** The brief flagged it as a watch item; VERSION held at `0.15.53.0`
across the whole run, unlike the original run which straddled three bumps.

**Provenance gap:** `flags: []` does **not** record `--feature-type`, and the decision
(`feature_type` / `legacy_reference` / `routing_source`) is not stamped on `run.json` at all. It
reaches the spine prompt as `source: parity-map` but never lands in the run record. For a
cross-run comparison that is supposed to distinguish a parity-port run from a new-surface run,
this is the one provenance field most worth adding — cheap, and S7 would need it.

### Metrics (v1 registry, all real)

| metric | value |
|---|---|
| `stages_reserved` / `ran` / `not_run` / `failed` | 14 / 10 / 4 / 1 |
| `stages_untraced` | **0** (the two pre-instrumentation runs: **13** and **13**) |
| `stage_attempts_total` | 10 |
| `stage_time_ms_total` | 9,869,334 ms (2.74 h of stage time) |
| `longest_stage` | `phase5a::1` — 2,682,729 ms (44.7 min) |
| `wall_clock_ms` | `unmeasurable` — "the run has no finalized_at, so its end is not a known point in time" |
| `llm_calls_total` / `without_output` | 9 / **0** |
| `llm_tokens_total` | input 107,916 · output 36,730 · **total 144,646** |
| `llm_calls_with_declared_model` | 3 |
| `artifacts_total` / `missing` / `bytes` | 12 / 1 / 242,307 |
| `steps_failed` / `steps_skipped` | 0 / 2 |
| `failure_paths_distinct` | 2 |
| `gate_failures` | 7 |
| `validation_rounds` | 4 |

### Trace health — clean

```
lines_total 159 · unparsable_lines 0 · write_failures []
```

Zero `WARN [run-trace]` across all phase logs; no sticky flag in `run.json`. **The trace is complete
— checked, not assumed.**

---

## Output 2 — the completeness gate, exercised end to end

The gate **evaluated** rather than deferring: the run classifies `abandoned` (no `finalized_at`,
trace tail older than the 6 h staleness window), and S6 evaluates abandoned runs on purpose.

```
20260717T011413Z-6d796d22  finalized  fail  14 violation(s)  untraced_stage
20260724T084616Z-bd9fc994  finalized  fail  15 violation(s)  untraced_stage
20260727T111947Z-b9510658  abandoned  fail   2 violation(s)  missing_declared_artifact
```

**Both violations read, not assumed** — and both are the same true positive:

```
missing_declared_artifact · gate phase_5a_review_refactor · phase5a::1 ·
  "declared the output …/phase5a_review_output_r1.md and it is not on disk"
```

`phase5a_review_output_r1.md` was declared as a phase output, then **renamed away twice** by
rejected-round archival (`.rejected-20260727_134126Z`, `.rejected-20260727_140418Z`). The artifact
genuinely is not at its declared path, so the gate is right — but **every rejected round will
produce this violation on every future run.** That is a tuning decision for S7/S9, not a bug:
either the archival should re-declare the moved path, or the gate should recognise a
`.rejected-<ts>` sibling as a relocation rather than a loss.

**Gate-inertness proof.** The gate is demonstrably live and discriminating, on three independent
grounds:
1. It returned **non-zero** violations here, so the plan's "if it reports zero, prove it is live"
   clause does not apply.
2. It reports *different* violation types for different causes — `untraced_stage` ×14/15 on the
   uninstrumented runs versus `missing_declared_artifact` ×2 here. An inert gate cannot
   discriminate.
3. Its expectations come from `PHASE_ORDER` × `cost_events.jsonl` only. `stages_untraced` fell
   **13 → 0** while the oracle stayed byte-stable, which is the signal S6 built it to produce.
   (Note the two numbers are distinct metrics and must not be conflated: `stages_untraced` is
   13 / 13 / 0 across the three runs, while the *violation counts* the CLI prints are 14 / 15 / 2.)

---

## THE HEADLINE FINDING — a structurally unsatisfiable phase-5a loop

Phase 5a rejected **twice**, with 22 violations that no phase-5a round can clear:

- `phase5a_fixture_feasibility_gate` — 18 violations
- `phase5a_risk_traceability` — 4 violations

Both gates read `coverage_spine.json` and `context/coverage_ledger_BCIN-8194.json`. **Neither reads the
reviewer's output.** The qa-reviewer proved this itself, fixed the three validators it *could*
reach (`context_coverage_audit` 3→0, `artifact_inventory_coverage` 1→0, `review_delta` 9→0), and
round 2 came back with the other 22 byte-identical. The attempts cap is 5; the loop would have
burned three more ~250 K-token rounds and halted.

### Cause 1 — the spine's evidence refs were not machine-resolvable (18)

`buildFrozenEvidenceResolver` accepts only a change id present in
`github_traceability_<KEY>.md`, or an `artifact.md#fragment` whose fragment is a literal substring
of a real context file. The spine carried free-text citations (`BCIN-8194:AC2`, `BCDA-10608`,
`BCIN-9138`) plus two illegal execution routes (`android_native`, `ios_native`; `EXECUTION_ROUTES`
is `browser | workstation_via_webstation | workstation_native_editor | mobile | api | manual`).

**Fixed during the pilot** by re-dispatching `qa-spine-resolver` with the exact contract. Result,
verified by executing the real gate: **`ok: true`, 18 → 0 failures**, and no value had to be
weakened to `unverified` — every free-text citation had a genuinely evidencing PR in the 21-PR
legal set (e.g. `BCIN-9138` → `PR-23950`, whose `changed_condition` literally is the
per-content-type default table).

The same call still returns **4 non-blocking warnings**, all on the P2 `i18n-label-locale`
dimension (observability preflight `unverified`). They do not block at P2, they were not touched,
and they are unrelated to the 18 — but "0 failures" is not "0 findings", and a future P0/P1
dimension in that state *would* block.

### Cause 2 — phase 3 minted risks against coordinates no scenario can declare (4)

| risk | priority | coordinate | in spine `platform_matrix`? |
|---|---|---|---|
| `risk_97326b8e` (RISK-1) | P0 | `IServer-Delivery` | no |
| `risk_4146d92f` (RISK-2) | P0 | `REST-Subscription` | no |
| `risk_19b216cd` (RISK-22) | P1 | `ReportEditor-Panel` | no |
| `risk_63e43d4e` (RISK-20) | P2 | `Workstation-Subscription/authoring` | no — matrix has `consumption` only |

The ledger *knows*: its `coordinate_universe` splits 11 `supported` (derived from the spine's 4
`platform_matrix` tokens) from exactly these 4 `evidence_named`. The gate matches
`risk.coordinates[]` against the draft's `Applies to:` tokens, and `validateVocabulary` restricts
`Applies to:` to `platform_matrix` — so these four can never match, by construction. Phase 4a
noticed and substituted `Library-Subscription/authoring`, disclosing it in a
`## Coverage Contract Notes` section; the mechanical gate does not read prose.

**This is still open.** The honest fix is not uniform:
- RISK-1/2/22 are real, testable coordinates (`api`, `api`, `browser` routes) legitimately missing
  from `platform_matrix` → add them to the spine, then a refactor round to declare them.
- RISK-20 is different: the spine is *correct* that Workstation `authoring` is unconfirmed. Its
  designed escape hatch is a `deferred_coverage[]` entry — which requires `approval_role` and
  `approved_by`, **an operator signature that must not be fabricated.**

---

## Other findings the pilot surfaced

### 1. `SIBLING_EVIDENCE_NOT_CITED` is a false negative, and it writes itself into the artifact

The promoted spine carries **5 valid sibling tokens** on `dimensions[11,12,20,22].source` and
`interactions[3].source`. The orchestrator nonetheless logged
`SIBLING_EVIDENCE_NOT_CITED: resolver did not cite after 1 feedback round` and stamped that reason
permanently into the spine:

```json
{ "source": "sibling_plans", "outcome": "empty",
  "reason": "resolver did not cite after 1 feedback round" }
```

`validateSiblingConsumption` (`spine/spineCompletenessContract.mjs:73`) reads only
`source_accounting`, **never the citation strings**. The resolver carried `outcome: "empty"`
forward from its first attempt and did not update its own accounting when it added citations. So a
correct resolver is recorded as non-compliant, and any downstream consumer trusting
`source_accounting` will believe no sibling evidence was used. Self-confirming, and durable.

### 2. Token accounting under-reports by ~17.8×

All 9 `llm` records carry `token_source: estimated`, because every subagent `## Usage` block
reports zeros — precisely the inconvenient case S5 pinned with the BCIN-8194 phase4a fixture.

| source | tokens |
|---|---|
| `run_report.metrics.llm_tokens_total` | **144,646** |
| Harness-measured across the 12 real dispatches | **~2,579,769** |

The estimator works from prompt/output bytes and cannot see the subagent's actual context. The
trace is *honest* — it says `estimated`, and `llm_tokens_unmeasured_calls` is 0 — but any cost
metric built on it will be off by more than an order of magnitude. **Do not put
`llm_tokens_total` on a dashboard without the `token_source` badge beside it.**

### 3. The model registry works exactly as S5 claimed, on live data

| call | `model_source` | model |
|---|---|---|
| `phase2_5::…::spine-*` ×2 | `declared` | `"sonnet"` |
| `phase4_5::…::xf-audit` | `declared` | `"claude-sonnet-4-6"` |
| `phase5a::…::phase5a` | `inherited` | unmeasurable |
| phase1 ×2, phase3, phase4a, phase4b | `unnamed` | unmeasurable |

S5's three registry assertions confirmed in production, not in a fixture.

### 4. `errors.steps_by_path` grouping works — and exposes an inconsistency

```
confluence_page_title  skipped  outcome_code "no_seed_url"  count 1
jira_feature_summary   skipped  outcome_code null           count 1
```

S4's convention is that a reason's first token is a machine-readable outcome code
(`^[a-z][a-z0-9_]*:`). The confluence step follows it; **the jira summary step does not** — its
reason is bare prose ("jira returned no summary for BCIN-8194"), so it groups under a `null` code.
One-line fix, and it matters because both enrichments failing is what degrades the wiki query.

### 5. Finding #8 (retrieval self-citation) reproduced live

The single article retrieved was
`knowledge/operational/snapshot-subscription-email-delivery-facade-and-qa-plan-validator-gates-BCIN-8194.md`
— `source: qa-plan-orchestrator/BCIN-8194`, created 2026-07-18 by **BCIN-8194's own first run**.
The pilot retrieved its own prior output as prior knowledge.

Phase 3 dismissed it on the merits, and was right to: the article asserts that a user without the
email privilege still gets Snapshot, which is **wrong as an absolute** — a second orthogonal
"Subscribe to History List" gate can remove Snapshot entirely. Taking it at face value would have
produced a false-passing negative test. This is the concrete harm behind finding #8, and it is
now an evidenced case for the S11 eval, not a hypothetical.

### 6. S10 verified live

- `#6` — `wiki_knowledge_matches: [{slug, score: 1, matchedTerms: ["bcin-8194"]}]`. Persisted.
- `#3` — `refine.mjs` has 4 wiki refs (was 0); `final/wikiInjectionHook.mjs` exists;
  `rawCollector` takes `sourceRunDir`; `phaseDispatch.mjs:85` delegates to the shared hook.

### 7. `archiveFailedRoundOutputs` — one of two live call sites is still uninstrumented

`validationRunner.mjs:150` passes `{ runDir, phaseId }`, so a failed archive records an
`archive_rejected_round` step. **`spawn/runSpawnPhase.mjs:186` passes only two arguments**, so a
failed rename there is still silent. (The absence of the step in this run is *correct* — both
archives succeeded, and the record only fires on failure.)

### 8. Manual-resume handshake gotchas, for the backtest operator

- **Node writes only `.prompt.txt` sidecars.** The agent's *response* must be written to
  `args.output_file` by the operator, or the phase re-spawns. Phase 1 re-spawned once for this.
- **Phase 3 additionally needs `phase3_output.md`.** `isPhase3ResumeAfterDispatch()` keys off that
  filename; without it `preparePhase3Artifacts()` re-seeds the ledger from the spine and
  **overwrites the whole phase-3 output**. `resolvePhaseSpawnOutputFiles` does not list it, so the
  subagent will not write it — the parent must.
- **`PHASE_2_5_INVALID_SPINE`'s remedy is not sufficient as stated.** It says "delete
  `coverage_spine.json` so the resolver re-dispatches". Deleting it and writing a corrected file
  out-of-band does *not* satisfy the orchestrator: it re-dispatches through
  `coverage_spine_resolution_attempts/<gen>/<hash>-r1.json` and writes its own
  `context/phase2_5_round_feedback.md`. Follow the attempts path.
- **The spine taxonomy checker wants exact strings.** The resolver's first spine was rejected for
  `settings-persistence` "neither covered nor disposed" after it reasoned that its dimensions
  "already overlap those axes". The match is exact/normalized string equality against
  `references/interrogation-taxonomy.md`, not token overlap.

---

## What was NOT observed, and why

**The phase-7 `qa-wiki-compiler` SPAWN_MANIFEST did not appear** — because the run never reached
phase 7, not because S10 is inert. This is the brief's stated watch item and it remains
**unverified end to end**. Corroborating evidence that the wiring is live: S10's own handoff records
a real `--refine` finalize producing
`SPAWN_MANIFEST: …/knowledge/raw/qa-plan-orchestrator/BCIN-8194/spawn_manifest_compile.json` with
46 collected files. But this pilot did not reproduce it.

`knowledge/raw/qa-plan-orchestrator/BCIN-8194/` was never created — it is a phase-7 product, and
21 other feature dirs exist beside it. `git status` is byte-identical to the pre-run baseline.

**Correction to the pilot brief's premise — the parity-map was never empty.** The brief stated
"`references/parity-map/` is EMPTY, so there is no persisted decision for BCIN-8194 and Phase 2.5
halts with exit 5". That path does not exist at the repo root; the real store is
`skills/qa-plan-orchestrator/references/parity-map/`, it is **git-tracked**, and it already held
`BCIN-8194.json` dated 2026-07-21 — four days before this run:

```json
{ "feature_type": "parity-port",
  "legacy_reference": "MicroStrategy Web History List subscription",
  "capability_applicability": "required",
  "capability_matrix": "capability-matrix-microstrategy-web-history-list-subscript-44e7bd64",
  "capability_reference_hash": "44e7bd64…330e" }
```

It is written at routing time by `capability/parityMapStore.mjs` (`persistFeatureDecision`), called
from `featureRouting/decisionContext.mjs:55` — **not** a phase-7 product. Three consequences:

- The `--feature-type` declaration was belt-and-braces, not load-bearing. `resolveFeatureDecision`
  prefers the declaration, and both channels agreed exactly, so the run is still a faithful
  reproduction — but exit 5 would not have fired without it either.
- **This is the real reason the exit-6 required-consumption gate never fired**, which the brief
  expected as a legitimate second halt. The shard already binds `capability_matrix` with a matching
  `capability_reference_hash`, so `capabilityAssociationMatchesDecision` resolves and the spine
  consumed 6 stanzas from that article (`source_accounting.capability_matrix.outcome: "used"`).
  The capability lane was on; it was simply already satisfied.
- The backtest brief should not repeat the "parity-map is empty" premise. Check
  `skills/qa-plan-orchestrator/references/parity-map/<KEY>.json` per feature first — `BCIN-8171`
  and `BCIN-8337`, two of the five backtest candidates, already have shards too.

**Phases not run:** `phase4c` (legacy drafting mode — correct), `phase5b`, `phase6`, `phase7`.

---

## Dispatch log — 12 dispatches (brief estimated ~14)

| # | phase | agent | subagent tokens |
|---|---|---|---|
| 1 | phase1 | general-purpose (jira) | 135,017 |
| 2 | phase1 | general-purpose (github) | 220,584 |
| 3 | phase2_5 | qa-spine-resolver | 162,229 |
| 4 | phase2_5 | qa-spine-resolver (taxonomy fix) | 196,956 |
| 5 | phase2_5 | qa-spine-resolver (sibling citation) | 248,243 |
| 6 | phase3 | general-purpose | 258,147 |
| 7 | phase4a | general-purpose | 320,256 |
| 8 | phase4b | general-purpose | 269,199 |
| 9 | phase4_5 | qa-xf-auditor | 120,638 |
| 10 | phase5a | qa-reviewer (round 1) | 247,859 |
| 11 | phase5a | qa-reviewer (round 2) | 274,518 |
| 12 | phase2_5 | qa-spine-resolver (evidence-ref fix) | 126,123 |
| | | **total** | **2,579,769** |

Wall clock 11:19Z → 14:04Z ≈ **2 h 45 min** of pipeline time against the brief's ~1.6 h estimate,
and that is *without* reaching phases 5b/6/7. **Budget 4–5 h per supervised run for the backtest.**

---

## DECISION 11 — should S7, S8, S9 be built?

Grounded in what this report actually shows.

### S7 (cross-run index + eligibility floor) — **BUILD. Highest value of the three.**

The evidence is direct. `runReportCli --feature BCIN-8194` already prints a three-run table, and
reading the durable records beside it shows `stages_untraced` going 13 → 13 → **0** — the clearest
single proof the instrumentation works. Note the CLI itself prints only
`run_id · status · verdict · N violation(s) · types` (`trace/runReportCli.mjs:67`); the
`stages_untraced` column does **not** exist yet, and adding it is a concrete, one-line S7 deliverable.
Three further needs the pilot hit:

- Three runs exist for one feature already, and the backtest adds five more features. Enumerating
  by directory is the missing piece, and it is small.
- `version_drifted` / `fingerprint` are being stamped now and have **no reader**. S7 is the reader.
- The eligibility floor is needed *before* the backtest, not after: the two pre-S0 runs carry
  `fingerprint: unknown` and would otherwise pollute every metric view with runs that predate the
  instrumentation.

**Add one thing first:** stamp `feature_type` / `routing_source` into `run.json` provenance. The
facts do exist elsewhere in the run — `task.json` carries `feature_type` and `legacy_reference`,
and so does the tracked parity-map shard — but `run_report.json` builds its provenance block from
`run.json` alone, so the *report* cannot distinguish a parity-port run from a new-surface one.
S7 compares reports, so that is the copy that matters.

### S8 (annotations) — **DO NOT BUILD. Blind spot 8's test fails.**

Blind spot 8 states the test precisely: *"Annotations are only worth it if something consumes them.
`feedback/` is committed so `lib/eval-harness` can read it as labelled data. If that link is never
built, drop annotations."*

The pilot produced no evidence that link is close to existing — and it produced strong evidence
that the effort belongs elsewhere. Every genuinely interesting thing the pilot found was **already
machine-readable without a human annotation**: the `no_seed_url` outcome code, the
`missing_declared_artifact` violation, the `token_source: estimated` badge, the
`model_source: unnamed` tag, the `steps_by_path` grouping. What a human would have added on top is
commentary, not data.

Meanwhile the pilot found *two* defects that are exactly what annotations would paper over:
`source_accounting` disagreeing with the spine's own citations, and risk coordinates that no
scenario can declare. Both should be **fixed in code**, and a comment field would make it
comfortable not to.

There is also a live counter-example to the anchor model in this very report: the plan's anchor
candidate is `campaign_<hash>`, and this run's phase 5a churned the draft across two rounds while
its risk ids (`risk_97326b8e` &c.) stayed stable. **Anchor to risk/scenario ids, not campaigns**,
if S8 is ever revisited.

Revisit only when someone writes the `lib/eval-harness` consumer *first*. Build the consumer, then
the producer — not the reverse.

### S9 (dashboard) — **DEFER. Not "no", but not now.**

n=1 instrumented run. Blind spot 11 warns a grid without a real "needs attention" rule becomes
wallpaper, and today there is no way to calibrate that rule — the only two thresholds the pilot
suggests are "violations > 0" (which fires on every run with a rejected round, per the
`missing_declared_artifact` finding above) and "stages_untraced > 0" (which is now always 0).

**Do the backtest first.** Five diverse features at one known version is what makes a threshold
defensible rather than invented. If S7 lands and the CLI table proves sufficient for the backtest,
that is itself evidence about how much dashboard is actually needed.

**Recommended order:** fix the two spine/ledger defects → S7 (+ the provenance field) → BACKTEST →
re-decide S9 → S8 only if an eval-harness consumer exists.

---

## To resume this run

Three things stand between it and a finalized run:

1. **Already done:** `coverage_spine.json` evidence refs and execution routes corrected;
   fixture gate verified at **0 violations**.
2. **Open — needs a decision:** the 4 risk-traceability coordinates. RISK-1/2/22 need
   `platform_matrix` entries plus a refactor round to declare them; RISK-20 needs a
   `deferred_coverage[]` entry carrying `approval_role` / `approved_by` — **an operator signature,
   not something an agent should invent.**
3. `phase5a_attempts` is at **2 of 5**. Two rounds remain before the cap halts the phase.

```bash
cd /Users/xuyin/Documents/Repository/qa-skills
SPAWN_BRIDGE=orchestrator bash skills/qa-plan-orchestrator/scripts/run.sh BCIN-8194 --resume
```

Regenerate the report at any time (safe, idempotent, reads a live run dir):

```bash
node skills/qa-plan-orchestrator/scripts/lib/trace/runReportCli.mjs --feature BCIN-8194
```

---

## Suggested follow-up fixes, in priority order

1. `validateSiblingConsumption` should check actual citation tokens, or the resolver must update its
   own `source_accounting` — today a compliant spine is recorded as non-compliant, permanently.
2. Phase 3 must mint risk `coordinates[]` from the spine's `platform_matrix`, or the risk gate must
   read `coordinate_universe.evidence_named` and defer those rows explicitly. As shipped, an
   evidence-named coordinate is an unbreakable phase-5a deadlock.
3. The spine resolver's role definition should teach the *resolvable* evidence-ref forms
   (change ids from `github_traceability_<KEY>.md`, or `artifact.md#fragment`) and the legal
   `EXECUTION_ROUTES`. Both defects were pure schema ignorance and cost three dispatches.
4. `jira_feature_summary`'s reason needs an outcome-code prefix, per S4's convention.
5. `runSpawnPhase.mjs:186` should pass `{ runDir, phaseId }` to `archiveFailedRoundOutputs`.
6. Decide whether `.rejected-<ts>` archival should re-declare its artifact, or whether the
   completeness gate should treat it as a relocation.
7. Set `SPAWN_BRIDGE=orchestrator` in `.env`, or in the backtest brief's invocation.
