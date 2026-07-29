# Plan: Run trace, error analysis, and a multi-run QA dashboard

Status: awaiting approval (**revision 3** — rewritten after a grilling pass that verified every
revision-2 claim against the code. Three central claims failed; four unknown facts surfaced. The
architecture changed as a result.)
Author: session 2026-07-26, revised 2026-07-27
Motivating artifact: `output/qa-plan-orchestrator/BCIN-8194/artifact_map_BCIN-8194.xlsx`

## What changed from revision 2, and why

Revision 2's architecture rested on three assertions. All three are false.

| Rev-2 assertion | Verified result |
|---|---|
| "**380 references** to `output/qa-plan-orchestrator` make re-pointing the path infeasible" | 386 line-hits, but **4** are load-bearing path constructions. The rest are comments, error strings, test fixtures and ~25 frozen historical spec docs. Re-pointing is a small change. |
| "Composite run ID `<started_at>-<run_key[0:8]>` fixes the duplicate-`run_key` problem" | It **collides on exactly the two pairs it was invented to fix** — `started_at` is inherited too. |
| "`semanticIdFor()` is the annotation anchor for scenarios, already migration-tracked" | Scenarios carry **no** semantic ID. Prefixes are `risk\|check\|campaign\|probe` only. `id_migrations` is `[]` and is intra-run by construction. |

Four facts revision 2 did not know:

1. **Nothing ever mints a run identity.** `runStateIO.mjs:82` is
   `const runKey = envRunKey || existingTask?.run_key || randomUUID()` — with a `task.json` on disk,
   `run_key` *and* `started_at` are inherited. And `run.sh:109` is `--resume) ;;` — the flag is
   parsed and discarded. A "re-run" is byte-indistinguishable from a resume. **This, not
   `resolveDefaultRunDir`, is the root cause of history loss.**
2. **Run dirs resolve to the *worktree* root, not the main root.** Both resolvers derive from module
   location (`runStateIO.mjs:20`, `common.sh:5`). Three worktrees hold stranded runs right now.
   A second, independent destruction channel revision 2 never mentioned.
3. **There is no CI.** The only workflow is `.github/workflows/release.yml`, triggered on `v*` tags,
   with **no test step**. Revision 2 made a ratchet test a load-bearing mitigation.
4. **`confluenceTitleFetcher.mjs` never throws.** It returns `null` from four distinct points. The
   outer `catch { /* non-fatal */ }` at `wikiKnowledgeRetrieval.mjs:82` has never fired, so
   rev-2's Step 4 would have recorded `status:"ok"` and its stated acceptance test would have failed.

Consequences: archive-on-start is replaced by run-scoped directories; the composite ID becomes a
minted directory name; subagent receipts, mtime backfill, the `.history/` tier, the re-anchoring UI,
run-vs-run deltas and the archive management UI are all cut.

---

## Context (required)

The BCIN-8194 workbook is a **hand-built, one-off audit**. `grep -rl "artifact_map"` returns zero
hits — no code produces it. The pipeline emits ~200 artifacts per run into
`output/qa-plan-orchestrator/<ID>/` with no machine-readable record of what produced what, what went
in, what came out, or what silently failed.

### What exists today (verified)

| Capability | Where | State |
|---|---|---|
| Stage lifecycle events | `lib/cost-tracker/lifecycle.mjs:14-43` → `cost_events.jsonl` | **Works.** open/close/fail/skip per (stage, attempt). Present in 22 of 30 run dirs. Spine to extend, not replace. **This is the trace layer's independent oracle.** |
| Canonical phase registry | `workflowState/phaseOrder.mjs:6` — `PHASE_ORDER`, 14 phases | **Works.** The gate's second independent oracle. |
| Single phase choke point | `cli/phaseDispatch.mjs:116-153` | Every phase routes through `dispatchPhase()`. One seam. |
| Per-phase validator records | `eval/<phase>_post_validation.json` via `postValidate/validationRunner.mjs:160` | **Works**, never consolidated. |
| Rejected-round preservation | `validationRunner.mjs:59-70` → `.rejected-<ts>` | **Works.** BCIN-8194 has 4. |
| Partial IO ledger | `run.json.spawn_history[].artifact_paths` | **Works for phase0 source families only.** 4 entries in BCIN-8194. |
| LLM call triple | `.orch-<phase>-manifest.json` + `<out>.prompt.txt` + `<out>.md` | Present but **unlinked**. |
| Agent identity | 6 of 13 manifests carry `openclaw.agentName`; 4 resolve to a declared `model:` in `.claude/agents/<name>.agent.md` | **Code-derivable.** No receipt needed. |
| Token usage recovery | `lib/cost-tracker/usageParser.mjs:36-192` | **Works**, distinguishes reported vs `estimated_fallback`. |
| Deterministic semantic IDs | `risk/semanticId.mjs:23` — prefixes `risk\|check\|campaign\|probe` | **Works — but not for scenarios.** `campaign_<hash>` is the finest content-addressed unit that exists. |
| Reusable dashboard pattern | `skills/fix-tracker/scripts/server.mjs` (68 lines) | Proven. Read-only GET today. |
| LLM eval harness | `lib/eval-harness/` + 8 suites in `benchmarks/` | **Works.** Where semantic quality belongs. |
| Test base | vitest; 417 qpo + 95 lib tests | Healthy — but **not run by CI**. |

### The real gap 0 — there is no run boundary

`resolveDefaultRunDir()` (`workflowState/runStateIO.mjs:140-147`) returns
`output/qa-plan-orchestrator/<featureId>` — one directory per feature. But the deeper problem is
that even with a fresh directory, **nothing marks where one run ends and the next begins**:

- `runStateIO.mjs:82` inherits `run_key` from any existing `task.json`.
- `workflowStateDefaults.mjs:113` stamps `started_at` only when `defaultRun` is constructed, i.e.
  only when no `run.json` exists.
- `run.sh:109` discards `--resume` entirely.

The nine hand-made backup directories are the visible symptom. Read their keys:

```
BCIN-8194        bd9fc994  started 2026-07-24T08:46:16Z  finalized 13:23:42Z
BCIN-8194-bak    6d796d22  started 2026-07-17T01:14:13Z  finalized 07-18T12:47Z   ← distinct run
BCED-4819                     29ec4c98  started 2026-05-26T04:45:05.112Z  finalized 09:29:40Z
BCED-4819-pre-rerun-backup    29ec4c98  started 2026-05-26T04:45:05.112Z  finalized 06:47:14Z
BCIN-8337                     52d8abcd  started 2026-07-12T02:46:42.760Z  finalized 07-15T06:13Z
BCIN-8337.legacy-20260712-r1  52d8abcd  started 2026-07-12T02:46:42.760Z  finalized 07-12T05:21Z
```

The `-pre-rerun-backup` and `.legacy-*` pairs share **both** `run_key` and `started_at`. They are not
two runs with a colliding key — they are **one run record, snapshotted mid-flight and continued.**
A composite `<started_at>-<run_key[0:8]>` produces one identical ID for each pair, so it cannot
disambiguate them, and it did not need to: the ambiguity is manufactured by the absence of a run
boundary, not by weak identity.

### Gap 0b — the worktree strand (new, and it is losing data now)

`REPO_ROOT` derives from module location in both resolvers, so **every worktree writes its own
output tree**. Three currently hold runs that die with the worktree:

```
.claude/worktrees/angry-heyrovsky-4678d1   1 run
.claude/worktrees/gallant-moore-b43a68     1 run
.claude/worktrees/mdx-benchmark            1 run
```

Same failure class as the `strategy_test_run_dir` strand in qa-browser-test. Fixed in S0 by
resolving to the main worktree root via
`git rev-parse --path-format=absolute --git-common-dir` → `dirname` (returns `<main>/.git` from both
the main checkout and any linked worktree; `--path-format=absolute` is required, since plain
`--git-common-dir` returns the relative string `.git` from the main checkout). Filesystem-only
fallback: walk up to the nearest `.git` — a **directory** in the main worktree, a **file** in a
linked one.

### The four original gaps

1. **Phase logs are not persisted.** `run.sh:190` captures `out="$(node "${PHASE_BIN}" … 2>&1)"`,
   greps it, passes 2048 bytes to the fail hook — then `run.sh:195` **does** `printf '%s\n' "${out}"`,
   so it reaches stdout. *Correction to rev-2: the output is not discarded, and a WARN line would
   have been visible.* What is missing is **persistence** — nothing lands on disk for later
   forensics. That is the gap S3 closes with a `tee`.
2. **Silent failures erase their own evidence — in three shapes, not one.** In
   `skills/qa-plan-orchestrator/scripts/lib` alone: **14** empty/comment-only catches, **8**
   `catch { return null }`, **6** catch-with-only-`console.log`. Rev-2 counted only the first shape,
   which is why it missed the P0 case (see gap 2b).
3. **No input/output ledger.** Nothing declares which files a phase read or wrote, beyond phase0's
   `spawn_history[].artifact_paths`.
4. **`run.json.validation_history` is `[]`** despite 4 rejected rounds and 2 halts.

### Gap 2b — the P0 case is not the shape rev-2 targeted

`enrichConfluencePageTitle` (`phase0/wikiKnowledgeRetrieval.mjs:68`) calls
`fetchConfluencePageTitle`, which **never throws**. `artifact/confluenceTitleFetcher.mjs` returns
`null` from four points:

```
:21  no pageId extractable from the URL
:22  missing baseUrl / email / apiToken
:35  !res.ok            ← the interesting one; status code is discarded
:37  its own catch
```

BCIN-8194 *does* have a `seed_confluence_url` (verified in `task.json`), so the function ran and
returned null — but the outer `catch { /* non-fatal */ }` never fired. Wrapping that catch in
`traceStep` would record `status:"ok"` with the title still null. **The instrumentation has to go
inside the fetcher, and it must capture which of the four returns fired.**

### Confirmed workbook findings

`#3` verified: `grep -c "wiki\|injectKnowledge" refine.mjs` → **0**; `knowledge/raw/qa-plan-orchestrator/`
has no `BCIN-8194` despite that run having `qa_plan_final_pre-refine_*.md`.

`#7` verified and **narrower than stated**: `wikiRetrieval.mjs:106` excludes only `deprecated`.
But `strategy-knowledge/SKILL.md:271` already says drafts "are immediately retrieval-eligible" —
the owning skill's doc is correct. The single wrong sentence is
`qa-plan-orchestrator/SKILL.md:686`. One line, one file. (47 of 589 articles are `draft`, so the
rejected alternative would have cut 8% of the catalog.)

### Hard architectural constraint

**Each phase is its own OS process** (`run.sh` loops `run_phase` → `node runPhase.mjs`). No shared
in-memory tracer; trace must be append-only JSONL on disk. And the LLM call happens *outside* node:
node emits `SPAWN_MANIFEST:` and exits, the agent dispatches the subagent, `--resume` re-enters a
fresh process. Node can bracket the call but cannot observe it.

### Requirements

- R1 — **All history runs per feature**, so enhancement/regression is visible.
- R2 — **One dashboard covering all features**, not one run at a time.
- R3 — **Comment + classify** anything unexpected.
- R4 — Shared `lib/run-trace/`; qa-plan-orchestrator first adopter, qa-browser-test adapter stubbed.
- R5 — Annotations persist **outside `output/`** and survive worktree deletion.
  *(Rev-2 wrote "git-committed" and justified it with "`output/*` is gitignored" — a non-sequitur.
  The requirement is durability of location; committing is a separate decision, resolved below.)*
- ~~R6 — Backfill the 30 existing runs~~ — **withdrawn.** See decision 9.

---

## Architecture — two tiers

| Tier | Location | Contents | Lifetime |
|---|---|---|---|
| **Run tree** | `<main-root>/output/<skill>/<feature>/runs/<run-id>/` | Everything a run produces today, plus `trace.jsonl`, `logs/`, `run_report.json`. Never clobbered — a new run is a new directory. | Until manually pruned |
| **Durable record** | `<main-root>/runs/<skill>/<feature>/<run-id>.json` | ~100 KB: run metadata, provenance, per-stage rollup, error analysis, metrics, artifact ledger (paths + hashes, not bodies). Survives `output/` cleanup and worktree deletion. Gitignored (decision 4). | Forever |

`<feature>/latest` is a **pointer file** updated **only on finalize**, so read-only consumers
(`parseQaPlan.mjs`, qa-summary, `publish.sh`) keep a stable path. It is never on a correctness path.

The `.history/` bulk-archive tier from revision 2 is **deleted** — with run-scoped directories every
run *is* its own archive.

### Run identity

- **Run ID** = `<started_at compact>-<run_key[0:8]>`, e.g. `20260724T084616Z-bd9fc994` — but its
  uniqueness authority is **`mkdir` with `recursive:false`**, not the string. On `EEXIST`, suffix
  `-r2`, `-r3`. Collision becomes structurally impossible rather than probabilistically unlikely.
- **A new run is minted** when phase0 is dispatched **without `--resume`**: new directory, new
  `run_key`, new `started_at`.
- **`--resume` becomes load-bearing.** It resolves to the unique run with `finalized_at: null`.
  Zero → `nothing to resume`. Two or more → **refuse**, list them, require `--run-id`.
- **Ambiguous fresh start is refused, not forked.** If an unfinalized run exists and `--resume` was
  not passed, abort and print the exact resume command. Never silently start a second run over a
  half-finished one.
- `FQPO_RUN_DIR` still overrides, and is now harmless: it names an explicit directory, so it cannot
  collide with or clobber a managed run.

### Provenance and eligibility

Every run stamps, at phase0 and again at finalize:

```
version_at_start, version_at_finalize, git_sha, flags[], seed_urls[], feature_type, routing_source
```

Both ends are required because **VERSION is a range, not a point**: the root `VERSION` file bumps
several times a day and **non-monotonically** (2026-07-24 alone: `0.15.49 → 0.15.51 → 0.15.49 →
0.15.52.0`, moving backwards as parallel worktree branches merged out of order). BCIN-8194's run
spanned 08:46→13:23 that day, straddling three bumps. When the two stamps differ the run carries a
deterministic `version_drifted` tag.

**Eligibility floor.** A configurable minimum version gates entry to the dashboard's metric views.
Comparison is on the **full dotted tuple**, not the major component — VERSION is `0.15.52.1`, so
major is always `0` and a major-version cut would admit everything. The floor is **forward-only**:
no existing run recorded its version and git cannot reconstruct it (non-monotonic bumps, plus the
operator's checkout may have been stale).

### Run status is derived, and mid-flight runs are visible

The dashboard enumerates `<feature>/runs/*/` **by directory listing**, never via `latest`. Status is
a deterministic predicate over `run.json` + trace tail:

| Status | Rule |
|---|---|
| `finalized` | `finalized_at` set |
| `in_progress` | `finalized_at` null, trace/`cost_events` activity within the staleness window |
| `abandoned` | `finalized_at` null, no activity past the window |

This matters more than it looks. Median run is ~1.6 h and **pauses at every `SPAWN_MANIFEST`**
waiting for the agent, so mid-flight is the *normal* state. And three runs on disk are permanently
mid-flight — `BCED-4945`, `BCIN-99999`, `create`, all `finalized_at: null`, last touched months ago.
A finalize-only record would make abandoned runs invisible forever, which is exactly the failure
class this plan exists to stop.

Because `report.mjs` is a pure function over the trace, the server runs it **on demand** against a
live run directory to produce a partial report. The completeness gate renders
**`not_yet_evaluated`** for `in_progress` runs — never `violations`, or every live run looks broken.
The eligibility floor still applies mid-flight, since `version_at_start` is stamped at phase0.

**Campaign-level progress is not in v1.** All 20 campaigns in BCIN-8194 are `status: "pending"`;
campaign status transitions happen in **qa-browser-test**, which is adapter-stub-only here. A
campaign appears in the artifact ledger as contract content, not as a progress row.

### Dashboard hierarchy (R2)

```
L0  All features         one row per feature × skill · type · run count · latest status ·
                         flags · open annotations                          ← default view
L1  Feature timeline     all runs of that feature, newest first, as facts side by side
L2  Run detail           EVERY phase in pipeline order — passed, skipped, failed, and
                         not-yet-run alike. Each row expands to inputs / outputs /
                         decisions & outcomes.
L3  Artifact detail      the artifact's content rendered inline + provenance + annotations
```

**L0 is exception-first** — default filter "needs attention" (failures, silent skips, missing
artifacts, completeness violations, unresolved annotations, abandoned runs). **L2 is
completeness-first** — *all* phases by default, since the point of a phase ledger is to answer "what
did phase N actually do" whether or not it failed. These defaults pull in opposite directions on
purpose: L0 triages across features, L2 explains one run.

**Every stage and step row is reserved**, whether or not it has data. A field with no source renders
`unmeasurable` **carrying a reason code**, never a blank and never a guess:

```json
{ "value": null, "measurable": false,
  "reason": "model inherited from session; manifest carries no agentName" }
```

The accumulated reason codes form a visible **instrumentation-gap backlog** — the dashboard tells
you what it cannot yet see, so gaps get closed deliberately rather than forgotten.

Explicitly first-class L2 rows: **sibling QA plan fetch** (164 considered → 5 selected → 159
rejected, ranker version + config hash), **coverage spine resolver** (feature_type, tier, routing
source, legacy reference, 12 dimensions, the 3-rewrite `.bak` chain), and **phase4c compress/dedupe**
— which shows *skipped* **with the reason**: `drafting_mode: legacy` closed the gate, so
`qa-compress` never spawned, while deduplication still happened as the *duplicate gate* inside
phase5a's rounds. Different mechanisms; conflating them is exactly the error the flat Excel invited.

### Tag derivation policy

**Every tag, flag, metric, status and gate verdict is computed by code**, from a registry of
deterministic predicates over the run record. Never by an LLM. Determinism (or cross-run comparison
is meaningless), testability (a pure predicate is table-testable), and trust (a dashboard whose job
is to tell you what failed must not hallucinate a failure). Each tag renders a `RULE` badge with its
rule id.

**There is no LLM-authored element in v1.** Revision 2 carved out an optional L1 narrative; it is
cut. Its only job was to editorialise about run-vs-run deltas, which are themselves cut — and at
n=2 with an uncontrolled generator its claims are unfalsifiable. Being write-only protects the
*data*; it does not protect the *reader*, which is the thing that matters in a judgement-support
tool.

### Annotation model (R3)

`{anchor, classification, comment, author, ts, resolved}` appended to
`feedback/<skill>/<feature>.jsonl` — feature-scoped, so history is one stream.

```
{ scope: "run" | "feature",
  kind:  "stage" | "step" | "artifact" | "llm" | "campaign" | "run",
  ref:   <stage id | step name | relative path | llm call id | campaign_<hash>>,
  run_id: <set only when scope="run"> }
```

- `scope:"run"` — "this phase4a attempt failed oddly." Pinned to one run.
- `scope:"feature"` — "this case is not expected." Follows the feature across re-runs.
- For `kind:"campaign"`, `ref` is `campaign_<hash>` from `qa_execution_contract.json` — a real
  `semanticIdFor()` product, content-addressed, minted by existing code, ~2 scenario-titles per
  anchor. **Rev-2's `kind:"scenario"` is dropped: scenarios carry no ID of any kind.**

**Orphans are detected and shown; they are not re-anchored.** When a campaign's hash changes the
annotation lands in an **Orphaned** bucket so you can see your judgement stopped applying. Rev-2's
`id_migrations`-driven re-anchor button is **cut** — that table is `[]` in the only surviving run
that has the file, absent from the other three, and is written by phase3's *intra-run*
canonicalizer. It has never carried a cross-run row because it structurally cannot.

Classification vocabulary is deferred with S8 and will be chosen from what actually gets written
during the pilot — a controlled list of 3–4 terms, not the speculative 9.

### Metrics

`metrics` is an **open map** in the durable record, populated by pure extractors in one registry.
Adding a metric later = one pure function + a `schema_version` bump.

**v1 is within-run and cross-feature only. Run-vs-run deltas, trend columns and sparklines are cut.**
The comparison population today is four features at exactly two runs each — `BCIN-8194`,
`BCIN-7624`, `BCED-4819`, `BCIN-8337` — **none carrying comparability data and none able to acquire
it retroactively**. A delta at n=2 across an unknown number of generator versions is two numbers and
a subtraction. Deltas return once one feature has ≥3 runs above the eligibility floor.

- **Within-run:** completeness violations, rejected-round count, halt count, per-phase attempt
  counts, unmeasurable-reason backlog, cost, wiki articles applied, XF audit verdict counts.
- **Cross-feature at a point in time:** scenario count, spine dimension count, validator pass rate,
  which features never saved to the wiki.
- **Not shipped:** wall-clock duration. It is elapsed-including-idle — `BCIN-8194-bak` reads 35.6 h
  across two calendar days — so it measures operator availability, not pipeline cost.

---

## Decisions likely to change (required)

| # | Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|---|
| 1 | **History preservation** | Run-scoped dirs `<feature>/runs/<run-id>/` + `latest` pointer, resolved against **main worktree root** | Archive-on-start into `.history/` (rev-2) | **Low.** Only 4 load-bearing path sites. The rejected alternative was justified by an inflated count and still left the run-boundary problem unfixed underneath it. |
| 2 | **Run boundary** | `--resume` load-bearing; fresh start mints identity; ambiguous fresh start **refused** | `--new-run` flag; or mint per invocation | **Medium.** Touches the documented spawn re-entry protocol (`SKILL.md:486`), which already uses `--resume` — so the convention exists; only the wiring is new. |
| 3 | **`latest` semantics** | Pointer file, updated **only on finalize**; `--resume` resolves by run state and refuses ambiguity | `latest` = most recent run of any state, resume follows it | **Low to build, high if wrong.** A contested mutable pointer lets one worktree redirect another's resume, or ship the wrong plan from `publish.sh`, with no error. |
| 4 | **Commit store** | `feedback/` committed with `feedback/*.jsonl merge=union`; `runs/` durable-but-uncommitted at main root | Commit both; commit neither; separate repo | **Low.** Commit the irreplaceable (hand-authored judgement), not the recomputable. `.git` is already 1.0 GB, `runs/` is currently ignored by `**/runs` anyway, and committing to main root would dirty the main checkout on every run. |
| 5 | **Annotation anchor** | `campaign_<hash>` + two scopes; orphans **detected**, not re-anchored | `semanticIdFor()` scenario IDs (rev-2 — does not exist); title hash; mint real scenario IDs | **Medium.** Minting true scenario IDs later is additive. Rev-2's choice was unimplementable. |
| 6 | **Trace-write failure** | Non-fatal **and self-reporting**: stdout + a sticky flag in `run.json` (different file, different writer). Gate keyed on `PHASE_ORDER` × `cost_events.jsonl`, **never** `trace.jsonl`. Runs at finalize **and** at next run's phase0. | Hard-fail; or post-run gate over the trace (rev-2) | **Low.** Rev-2's gate was circular — a lost write and a stage that never ran are the same absence — and post-run-only never evaluates a crashed run, which is when writes are most likely lost. |
| 7 | **LLM identity** | `model` derived in code from `agentName` → `.agent.md` `model:`, tagged `declared` \| `inherited`. **No receipts.** `stop_reason` / `retry_count` render `unmeasurable` with a reason. | Subagents emit `<output>.receipt.json` (rev-2 Q2) | **Low.** Rev-2's receipt made an LLM the authoritative source for a dashboard field — violating this plan's own no-LLM-derived-data rule — and was optional by construction, so coverage would vary by which agent ran rather than by anything real. |
| 8 | **Eligibility** | Configurable version floor on the **full dotted tuple**; version stamped at start *and* finalize; `version_drifted` tag | Admit everything with a comparability warning | **Low.** Forward-only by necessity. |
| 9 | **Historical runs** | **One-time directory migration** into the new layout. No event reconstruction. | Backfill events from mtimes, all `fidelity:"inferred"` (rev-2 R6) | **Low.** The migration is what re-runs actually need (so they don't clobber baselines). Reconstructed events cannot answer *why* anything happened, and the whole `fidelity:"inferred"` rendering layer existed only to caveat data the eligibility floor now excludes. |
| 10 | **Archive management** | Read-only disk gauge on L0 + `run-trace prune --feature X --run-id Y` (refuses latest, refuses unfinalized) | Soft-cap banner + `POST /api/archive/{compress,delete}` in the UI (rev-2 Q3) | **Low.** "Never auto-delete" is preserved — enforced by there being no reaper rather than by a modal. Removes the two riskiest write paths and restores the clean "not a control plane" boundary rev-2 admitted it was breaking. |
| 11 | **Delivery order** | Ship **S0–S6 + S10**, run the BCIN-8194 pilot, *then* decide S8/S9 | Build S0–S11 straight through | **Low.** S8/S9 are the only genuinely optional tier. Decide them holding a real `run_report.json`. |
| 12 | **Backtest scope** | Pilot BCIN-8194 alone, then a stratified 5 spanning feature type and size — **after S10** | Re-run all ~18; or grow organically | **Low.** Variance beats volume: if metrics can't discriminate across 5 diverse features they won't across 18, learned at a third of the cost. Runs are ~1.6 h each and **supervised** (every `SPAWN_MANIFEST` needs agent dispatch), so 18 features is 18 sessions, not a batch job. |
| 13 | **Mid-flight visibility** | Enumerate `runs/*/` by directory; derive `finalized` \| `in_progress` \| `abandoned`; run the reducer on demand over live dirs; gate renders `not_yet_evaluated` while in progress | Durable record written only at finalize | **Low to build, high if omitted.** Mid-flight is the normal state (~1.6 h with `SPAWN_MANIFEST` pauses), and three runs on disk are permanently unfinalized. Finalize-only would hide exactly the runs most worth seeing. |
| 14 | Trace transport | Append-only `trace.jsonl` per run | SQLite; extend `cost_events.jsonl` | **Low.** Kept separate so cost aggregation stays byte-stable. |
| 15 | Record taxonomy | 5 kinds: `stage`,`step`,`io`,`llm`,`gate` | One generic event + free-form payload | **Medium.** Adding a 6th is cheap; renaming after data accrues needs a migration. |
| 16 | `step` granularity | One record per **named** independently-failing sub-call — all **three** silent shapes (14 empty catches, 8 `catch{return null}`, 6 catch-with-`console.log`) | Auto-instrument everything; stage-level only | **Low-medium.** Rev-2 counted only the first shape and therefore missed the P0 case. |
| 17 | Artifact bodies in L3 | Server streams from the run dir by path from the ledger | Copy bodies into the durable record | **Low.** Keeps `runs/…json` small. A pruned artifact renders as unavailable — surfaced, not silently blank. |
| 18 | Dashboard delivery | Thin node server (fix-tracker pattern) + `static/` — **pending decision 11** | Static self-contained HTML per run | **Low.** A server is needed at all only because of annotation writes and live-run reduction. |
| 19 | xlsx | Optional export from the durable record | xlsx as source of truth | **Low.** `~$artifact_map_BCIN-8194.xlsx` shows it is open in Excel now — auto-regenerating hits write locks. |

---

## Assumptions & open questions (required)

### Assumptions
1. "Each stage" = the 14 `PHASE_ORDER` entries **plus** `--refine`, which finding #3 shows is dark.
   *(Rev-2 and the mockup both say "16 stages"; the registry has 14. The mockup is wrong.)*
2. "Interactive" = filter/drill-down/annotate. The dashboard **reads** runs and **writes only
   annotations**. Not a control plane.
3. Local operator tool on localhost. No auth, no multi-user concurrency design — but run
   directories **are** shared across worktrees, so resume and `latest` are designed for concurrent
   access (decision 3).
4. "Case" in R3 covers pipeline items (stage/step/artifact/LLM) and **campaigns**. Not individual
   scenarios — they have no identity to anchor to.
5. Runs already overwritten before this lands are unrecoverable.

### Resolved questions

- **Q1 — resolved: correct the doc, keep the behaviour.** And it is one line, not a product
  decision: `strategy-knowledge/SKILL.md:271` is already correct; only
  `qa-plan-orchestrator/SKILL.md:686` is wrong. No retrieval-behaviour change.
- **Q2 — reopened and reversed: no receipts.** See decision 7.
- **Q3 — reopened and narrowed: never reap, and no archive UI.** See decision 10.

### Open

- **The classification vocabulary.** Deferred with S8, to be chosen from what the pilot actually
  produces.

---

## Blind spots

Items 1–3 are new in this revision; 4–6 are revised; the rest carry forward.

1. **There is no run boundary, and that — not the path — is why history dies.** Until S0 lands,
   every invocation is indistinguishable from a resume, so a "re-run" silently continues the
   previous run's record. This is why `-pre-rerun-backup` and `.legacy-*` share both key and
   timestamp with their live siblings.

2. **Worktrees are a second, independent destruction channel.** Three hold stranded runs today.
   Deleting one of those worktrees destroys its run with no trace anywhere.

3. **Mid-flight and abandoned runs must be first-class or the tool lies by omission.** Three runs on
   disk have `finalized_at: null` and have been untouched for months. A finalize-gated record shows
   a clean board while unfinished work rots.

4. **Cross-run comparison is only as good as run comparability — and today it is zero.** No existing
   run records VERSION, git SHA or flags, and git cannot reconstruct it (VERSION bumps several times
   a day, non-monotonically). Ship the fingerprint now; deltas come later.

5. **The LLM call is invisible to node, by construction.** An honest `llm` record has
   manifest/prompt/output hashes, wall-clock bracketing, attempt number, post-validation verdict,
   reported-or-estimated tokens, and a **code-derived** model with `declared`/`inherited` provenance.
   It cannot have true token count, stop reason, or internal retries — those render `unmeasurable`
   with a reason code.

6. **417 qpo unit tests exist and this bug still shipped — and there is no CI to run them.** The
   only workflow is `release.yml` on `v*` tags, with no test step. A ratchet test is only a
   mitigation if something runs it; S11 must decide where (a `run.sh` preflight, a git hook, or a
   real CI job). Until then the **runtime** completeness gate is the load-bearing mitigation, not
   the ratchet.

7. **"Unit test the LLM calls" is four different things.** Prompt builders → snapshot tests. Output
   parsers → table-driven over fixtures. The traced-call contract → ratchet. Semantic quality →
   `lib/eval-harness` judge gates, not vitest.

8. **Annotations are only worth it if something consumes them.** `feedback/` is committed so
   `lib/eval-harness` can read it as labelled data. If that link is never built, drop annotations
   and save the server. This is decision 11's actual test.

9. **The pilot, not backfill, answers the BCIN-8194 question.** Reconstruction from mtimes shows
   `confluence_page_title: null` as a *state*; only an instrumented re-run says which of the
   fetcher's four null-returns fired.

10. **Trace can become the thing that breaks runs.** Guarded by non-fatal writes — which is what
    makes trace loss silent. The self-reporting flag plus the independently-keyed gate is the fix.

11. **A 20-feature L0 grid needs a real "needs attention" rule, or it becomes wallpaper.** Note the
    rev-2 mockup already demonstrates the failure: its banner reads `78 M / 75M cap`, i.e. lit
    before a single new run. Any threshold that is on from day one is not a signal.

12. **Findings #2/#4/#9 are documentation drift and will re-drift.** The Stage Legend and workflow
    HTML should be *generated* from `PHASE_ORDER`. That's S10, and it's the only thing that stops
    finding #9 recurring.

13. **`--refine` is a second, divergent finalization path.** It bypasses phase7's post-finalization
    hooks entirely. Instrumenting phases but not `--refine` leaves the exact run shape that produced
    BCIN-8194 half-dark — and S10's `--refine` fix must land **before** the backtest, or the
    baseline is invalidated by our own change.

---

## Steps

TDD per CLAUDE.md — tests first. **S0–S6 and S10 are the committed scope.** S7–S9 and S11 are staged
behind the pilot (decision 11).

### S0 — Run identity, run-scoped dirs, main-root resolution *(do first; every day of delay loses data)*

**Files:** `lib/run-trace/paths.mjs` (main-root resolver), `lib/run-trace/runId.mjs` (pure),
`workflowState/runStateIO.mjs`, `run.sh`, `scripts/lib/common.sh`, `tools/qa-plan-portal/publish.sh`,
`skills/qa-summary/scripts/lib/run-lifecycle/phase0.mjs`,
`skills/qa-summary/scripts/lib/context-seeds/build_feature_context_spawn_manifest.mjs`.

- Main-root resolver: `git rev-parse --path-format=absolute --git-common-dir` → `dirname`, with the
  `.git`-is-a-dir-vs-file filesystem fallback.
- `resolveDefaultRunDir` → `<main-root>/output/qa-plan-orchestrator/<feature>/runs/<run-id>/`.
- Mint run identity at phase0 when `--resume` is absent; `mkdir {recursive:false}` is the collision
  authority, `-r2` suffix on `EEXIST`.
- Make `--resume` load-bearing: resolve the unique unfinalized run; refuse on zero or on ambiguity.
- Refuse an ambiguous fresh start; print the exact resume command.
- `latest` pointer file, written **only** on finalize.
- Stamp `version_at_start` / `git_sha` / `flags` at phase0; `version_at_finalize` at phase7.
- One-time migration of the 30 existing dirs into `<feature>/runs/<legacy-id>/`, **reporting the
  same-key/same-timestamp pairs as single runs with two snapshots**, not merging them silently.

**Verify:** integration test — two fresh phase0 dispatches on one feature yield two distinct run
dirs and an untouched first; `--resume` reuses; a fresh start with an unfinalized run present
**exits non-zero with the resume command in stderr**; two unfinalized runs make `--resume` refuse
and list. A worktree test asserts the resolved root equals the main root from inside a linked
worktree. `npm test` green, including `test-support/tests/testFixtureIsolation.test.mjs`.

**Shippable alone:** yes. It stops history clobbering, stops worktree stranding, and stamps version
without a line of trace, reducer or dashboard code.

### S1 — Trace contract (pure)
**Files:** `lib/run-trace/schema.mjs`, `events.mjs`, `digest.mjs` + tests.
Five record kinds, `schema_version`, provenance fingerprint, the `unmeasurable{value,measurable,reason}`
shape. Reuses `lib/cost-tracker/lifecycle.mjs` normalization so stage/attempt keys match
`cost_events.jsonl`.
**Verify:** `npx vitest run lib/run-trace/tests/`; grep asserts no `node:fs` import in the pure modules.

### S2 — Trace writer (I/O boundary)
**Files:** `lib/run-trace/writer.mjs` (`appendTrace`, `traceStep`) + temp-dir tests.
`traceStep(name, fn)` wraps a call and records ok/failed/skipped + reason. **On write failure:**
print to stdout *and* set a sticky flag in `run.json` — a different file written by a different
module, so the failure does not depend on the failing channel.
**Verify:** JSONL shape test; a forced-unwritable-dir test asserts the wrapped function's return
value and throw behaviour are byte-identical **and** that `run.json` carries the sticky flag.

### S3 — Instrument stages
**Files:** `cli/phaseDispatch.mjs` (stage + declared io per branch), `run.sh` (`tee $out` →
`logs/<phase>-r<n>.log`), `postValidate/validationRunner.mjs` (`gate` records; populate
`run.json.validation_history`).
**Verify:** `bash skills/qa-plan-orchestrator/scripts/run.sh <ID> --dry-run` yields `trace.jsonl`
with a stage record per dispatched phase and a non-empty `logs/`; `validation_history` non-empty.

### S4 — Convert the silent failures *(all three shapes)*
**Files:** `artifact/confluenceTitleFetcher.mjs` **first** — instrument all four null-returns
distinctly (no pageId / missing env / `!res.ok` **with the status code** / internal catch) — then
`phase0/wikiKnowledgeRetrieval.mjs:62,82`, then the remaining sites across the 14 empty catches,
8 `catch{return null}`, and 6 catch-with-`console.log`.
**Verify:** injected-failing-fetcher test asserts a `step` record with `status:"failed"` + a reason
that names **which** return fired, and byte-identical non-fatal caller behaviour. Acceptance: a
phase0 re-run for BCIN-8194 states which of the four paths produces the null title.

### S5 — LLM call records
**Files:** `lib/run-trace/llm.mjs`; hooks in `spawnAgents.mjs` / `spawn/runSpawnPhase.mjs`;
`lib/run-trace/agentRegistry.mjs` (manifest `agentName` → `.agent.md` `model:`).
Joins manifest + prompt + output + attempt + verdict + `usageParser` tokens with
`token_source: reported|estimated`, and a model with `model_source: declared|inherited`.
**Verify:** fixture test over BCIN-8194's real `.orch-phase4a-*` manifest + `phase4a_output_r1.md` +
`.prompt.txt` → one complete `llm` record; registry test asserts `qa-spine-resolver`→`sonnet`,
`qa-xf-auditor`→`claude-sonnet-4-6`, `qa-reviewer`→`inherited`; absence test asserts unsourced
fields render `unmeasurable` **with a reason**, never guessed.

*(Rev-2's Step 5b — subagent receipts — is deleted. See decision 7.)*

### S6 — Reducer, metrics, completeness gate (pure)
**Files:** `lib/run-trace/report.mjs`, `metrics/` extractor registry → `run_report.json` + the
durable `runs/<skill>/<feature>/<run-id>.json`; `lib/run-trace/status.mjs` (run-status predicates).
Per-stage rollup, artifact ledger, error analysis, v1 metrics, provenance fingerprint, and
`completeness[]`: untraced stages, never-closed steps, declared-but-missing artifacts, LLM calls with
no output. **Gate expectations come from `PHASE_ORDER` × `cost_events.jsonl` only.** Callable against
a live run dir, returning `not_yet_evaluated` for `in_progress`.
**Verify:** table-driven tests including truncated trailing JSONL, duplicate stage opens, an `llm`
record whose output was deleted. **Independence test:** the gate module never reads `trace.jsonl`
for its expectations — asserted by import analysis and by a fixture where a stage is present in
`cost_events.jsonl` and absent from the trace, which must raise a violation. Determinism: same input
→ byte-identical output twice. Status test: a run dir with `finalized_at:null` and a stale trace tail
classifies `abandoned`; with a fresh tail, `in_progress`.

### S10 — Close the workbook findings *(before the backtest)*
`#3` wire `--refine` to the phase7 finalization hooks; `#2` drop the stale unconditional advisory;
`#4` merge the contradictory SKILL.md sections; `#6` persist retrieval score/matchedTerms;
`#7` **(Q1)** fix the single wrong sentence at `qa-plan-orchestrator/SKILL.md:686`; `#9`
**generate** the Stage Legend + workflow HTML phase rows from `PHASE_ORDER`. `#8` becomes an eval case.
**Verify:** re-run the workbook's evidence commands — `grep` for wiki refs in `refine.mjs` returns
hits; `knowledge/raw/qa-plan-orchestrator/BCIN-8194/` exists after a `--refine` finalize.

### PILOT — instrumented BCIN-8194 re-run
Run BCIN-8194 once on the instrumented pipeline. Produces the first real `run_report.json`, exercises
the completeness gate end to end, and answers the `confluence_page_title` question. **Decision 11's
evidence gate: S7–S9 are scoped after reading it.**

---

*Staged behind the pilot:*

### S7 — Cross-run index + eligibility floor
**Files:** `lib/run-trace/index.mjs` + CLI verbs; `run-trace prune`.
Build the all-features / all-runs index L0 reads, enumerating `runs/*/` by directory. Configurable
version floor on the full dotted tuple. `prune` refuses the latest run and refuses unfinalized runs.
**Verify:** index lists both BCIN-8194 runs as one feature; a run below the floor is excluded from
metric views but still listed; `prune` refuses on both protected cases.

### S8 — Annotations (R3)
**Files:** `lib/run-trace/annotations.mjs` (anchor model, orphan detection), `feedback/`,
`.gitattributes` (`feedback/*.jsonl merge=union`), `.gitignore` carve-out.
**Verify:** anchor round-trip; a feature-scoped annotation surviving a simulated re-run; a changed
`campaign_<hash>` reporting **orphaned, not dropped**; a simulated two-branch concurrent append
merging cleanly under `merge=union`.

### S9 — Dashboard (R1 + R2 + R3)
**Files:** `tools/run-dashboard/server.mjs` (fix-tracker pattern), `static/dashboard.html`.
Mockup [`docs/2026-07-26-run-trace-observability/dashboard-mockup.html`](../docs/2026-07-26-run-trace-observability/dashboard-mockup.html)
settles the IA **with these corrections**: no Δ column, no sparkline, no LLM narrative card, no
archive-management sheet, no soft-cap banner; 14 phases not 16; `in_progress` / `abandoned` run rows.
`POST /api/annotate` is the only write endpoint.
**Verify:** L0 lists all features incl. those whose only run is abandoned; L1 for BCIN-8194 shows its
runs as facts with no Δ; L2 renders all 14 phases incl. passed/skipped/not-run, phase4c carrying
`drafting_mode: legacy`; an `in_progress` run renders `not_yet_evaluated`, not violations; L3 returns
a requested artifact's real bytes with a matching sha; POST annotate survives restart. **Purity
test:** the tag registry is byte-identical across two runs on one input, and no tag/metric/gate code
path imports an LLM client.

> **BUILT, as S9-minimal.** See [`plans/2026-07-29-s9-minimal-dashboard.md`](2026-07-29-s9-minimal-dashboard.md)
> and [`tools/run-dashboard/README.md`](../tools/run-dashboard/README.md). Start it with
> `node tools/run-dashboard/server.mjs` (port 4317, also a `.claude/launch.json` entry).
>
> One deviation from the paragraph above, decided in that plan and not a slip: **`POST /api/annotate`
> is cut.** It was this step's only write endpoint, and blind spot 8 is the plan's own test for it —
> annotations are worth building once something consumes them, and no `lib/eval-harness` consumer
> exists across four handoffs. The server is read-only, enforced by a test that greps its source.
>
> phase4c's `not_run` reason comes from the committed Phase-Loop Truth Table
> (`skills/qa-plan-orchestrator/scripts/lib/docs/phaseLegendNotes.mjs`), which already says
> *"conditional — exhaustive mode only"* and is drift-guarded against `PHASE_ORDER` — rather than the
> dashboard asserting a causal link between `drafting_mode` and the closed gate that the trace does
> not record.

### S11 — Test + eval sweep, and give the ratchet a trigger
Ratchet: every `dispatchPhase` branch and every spawn site emits a trace record. **Decide where it
runs** — `run.sh` preflight, a git pre-push hook, or a real CI job — since `release.yml` has no test
step. Subprocess smoke tests per CLAUDE.md. One `lib/eval-harness` case for retrieval self-citation
(finding #8).
**Verify:** `npm test` green; ratchet **demonstrably fails** when a trace call is removed; the chosen
trigger demonstrably invokes it.

> **§1 is decided — the trigger is a CI job, narrow on purpose, and BLOCKED from actually running.**
> [`.github/workflows/tests.yml`](../.github/workflows/tests.yml) is configured for every
> `pull_request`, `push` to `main`, and manual dispatch. It does not execute: **Actions is disabled
> by MicroStrategy enterprise policy** on this EMU account — `PUT /actions/permissions
> {enabled:true}` returns `204` and reads back `false`, and repo-admin cannot override it. The same
> probe found `git tag --list 'v*'` is empty, so `release.yml` has never run either. Enabling Actions
> needs a GitHub Enterprise admin. Until then the file is correct and dormant, and **the repo still
> has nothing running its tests** — if that stays blocked, the pre-push hook below becomes the least
> bad option rather than the worst one, and that is the next session's call.
> The two rejected options are rejected for stated reasons:
> a `run.sh` preflight pays on every skill invocation and still lets a library change ship unchecked,
> and a pre-push hook is bypassed silently by `--no-verify` and does not exist at all on a machine
> that never installed it.
>
> The scope is `lib/tests/ lib/run-trace/tests/ test-support/tests/ tools/run-dashboard/tests/` —
> 99 files, 1610 tests, ~30 s locally, green on 3 consecutive runs. It is **not** the whole suite and
> must not become it by default: a measured full `npm test` on a loaded host failed 25 files with 2
> real breakages, because these suites spawn subprocesses and a saturated host kills the child. A job
> that is red for reasons nobody caused is worse than no job.
>
> **A correction to the earlier framing, which said the safe selector is "suites that do not shell
> out":** that is not what this scope is. Six files in it *do* shell out —
> `lib/run-trace/tests/{repoFacts,stampProvenance,paths,tracePurity,resolveRunDirCli}` and
> `tools/run-dashboard/tests/server` — including `resolveRunDirCli`, which was itself recorded as one
> of the two flakes seen in the wider `lib/ tools/` scope. What makes the scope stable is not the
> absence of subprocesses but their number: ~30 s of work does not saturate an otherwise-idle runner,
> and `test-support/spawnResilient.mjs` retries a child that was signal-killed or timed out. Widen
> this list only against a measurement, never against a directory name.
>
> `test-support/tests/` is in scope so that §2's trace ratchet gate lands somewhere that runs.
>
> **§1 REVISED, 2026-07-30 — the trigger is now a pre-push hook, and it executes.** The enterprise
> admin was asked and the answer was no, so the CI job stays dormant and
> [`.githooks/pre-push`](../.githooks/pre-push) is what runs the tests. Same four directories,
> byte-compared against the workflow by `tests/bash/pre-push-hook.bats` so the two lists cannot
> drift. Installed once per machine with `npm run hooks:install`.
> **`--no-verify` bypasses it silently** and it is absent on any clone that never installed it;
> neither is fixable from inside a hook, so both are printed by the hook itself rather than mitigated.
> Demonstrated both ways: with `isGateEvaluable`'s `status !== IN_PROGRESS` flipped to
> `status !== 'abandoned'`, a real `git push` was REFUSED with 17 tests red across 10 files;
> reverted, the same push passed 1644 tests and went through.
>
> One thing the hook itself had to fix, because it bit twice while being written: **git exports
> `GIT_DIR` into a hook's environment and children inherit it.** Six in-scope suites run `git init`
> in a temp directory, and with `GIT_DIR` set that re-initialises the REAL repository, writing
> `core.bare = true` into the common config — which breaks `git status` in the main checkout and in
> every linked worktree at once, while the first visible symptom is `source-hygiene.test.mjs`
> failing. The hook clears `$(git rev-parse --local-env-vars)` before it spawns anything.
>
> **§2 IS DONE, 2026-07-30.** [`test-support/trace-ratchet/`](../test-support/trace-ratchet/), gated
> by `test-support/tests/traceRatchetGate.test.mjs` — inside the hook's scope, which was the whole
> point of putting `test-support/tests/` in it. It measures three things and ratchets in two
> directions: `untracedSpawnSites` and `untracedDispatch` are CEILINGS (a new one fails), while the
> per-module count of `appendTrace`/`appendTraceSync` calls is a FLOOR (fewer than the baseline means
> instrumentation was deleted). A spawn site the analysis cannot read is reported as
> `unverifiableSpawnSites` and is NEVER baselineable, on the rule facadeImportAnalysis already
> applies to unresolvable chains.
>
> The tree is CLEAN at the baseline — all 18 spawn sites pass `runDir`, both dispatch tables route
> through one bracketed choke point, 22 trace calls across 8 modules — so the ratchet locks in a good
> state rather than recording debt. Demonstrated as the plan requires: deleting one `appendTrace`
> call turned it red naming `phaseTrace.mjs — 6 -> 5`; dropping one `runDir` turned it red naming
> `runSpawnPhase.mjs:147`; both green again on restore.
>
> **§3 IS DONE, 2026-07-30 — and it is this harness's first consumer.** Four handoffs recorded blind
> spot 8 as *"no `lib/eval-harness` consumer exists"*, which reads as though the harness did not.
> It does, and it is substantial; what was missing was anything calling it.
> [`lib/eval-harness/retrievalSelfCitation.mjs`](../lib/eval-harness/retrievalSelfCitation.mjs) is
> the pure scorer, [`adapters/retrievalSelfCitation.mjs`](../lib/eval-harness/adapters/retrievalSelfCitation.mjs)
> the one-stage adapter, and `npm run eval:self-citation` produces a real report. On the committed
> fixture it scores **0.75** — 5 articles retrieved, 3 independent, 1 written by a prior BCIN-8194
> run, 1 with no provenance.
>
> The three-way classification is the load-bearing part. An article with no provenance is `unknown`
> and is excluded from the denominator, never counted as independent: doing that would make the
> score IMPROVE the less the pipeline recorded, inverting the thing being measured. Likewise a run
> that retrieved nothing is `measurable: false`, not 1.0 — it has not achieved perfect independence,
> it has no retrieval to judge.
>
> **`gates: {}`, deliberately.** Whether a run should FAIL because it cited itself is a policy nobody
> has made, and an eval case is the wrong place to make it silently. Annotations are likewise NOT
> wired into the harness's gates on this pass.
>
> **A correction to how §2 was specified.** The prompt said a `trace` scope is "a third entry in
> `scopes.mjs`, not a new tool". Half right: `TRACE_SCOPE` does live in `scopes.mjs`, and the file
> walk and parser are reused — but it is deliberately kept OUT of the `SCOPES` map and has its own
> thin CLI. The shared `qpo-ratchet/cli.mjs` is built around size + dependency findings, batch
> assignments, `--close-batch` and facade imports; a trace finding has none of those, so `--scope
> trace` there would resolve into a tool that reads an `assignmentsPath` this scope does not have.

### BACKTEST — stratified 5, after S10
Re-run five features chosen for variance across feature type (parity-port / new-surface /
enhancement) and size (37–190 scenarios) — candidates: `BCIN-8171`, `BCIN-8038`, `BCVE-8234`,
`BCED-4819`, `BCIN-8337`. Establishes the zero-point cohort at one known version. ~10 h and 6
supervised sessions including the pilot.

---

## Verification (required)

Nothing claimed done without executed output in the same turn.

| Outcome | Exact check |
|---|---|
| Run boundary exists | Two fresh phase0 dispatches → two run dirs; `--resume` reuses; fresh start over an unfinalized run **exits non-zero** printing the resume command |
| Ambiguity refused | Two unfinalized runs → `--resume` refuses and lists both, requiring `--run-id` |
| Main-root resolution | From inside a linked worktree, the resolved run root equals the main worktree root |
| Migration honest | The `BCED-4819` and `BCIN-8337` same-key/same-timestamp pairs migrate as one run with two snapshots, reported — not merged silently, not split into two runs |
| Path change safe | `npm test` green incl. `testFixtureIsolation.test.mjs`; `publish.sh` and qa-summary resolve via `latest` |
| Trace contract pure | `npx vitest run lib/run-trace/tests/` + grep for no `node:fs` in `schema.mjs`/`events.mjs` |
| Write failure self-reports | Unwritable trace dir → caller behaviour byte-identical **and** `run.json` carries the sticky flag |
| Gate is not circular | Import analysis: gate never reads `trace.jsonl` for expectations. Fixture: stage in `cost_events.jsonl`, absent from trace → violation raised |
| Gate catches crashed runs | A run dir left unfinalized is evaluated at the **next** run's phase0 |
| Logs persisted | `ls output/qa-plan-orchestrator/<feature>/runs/<id>/logs/` non-empty |
| Silent failures visible, correctly targeted | Injected fetcher failure → `step` `status:"failed"` naming **which of the four null-returns** fired; caller behaviour byte-identical |
| P0 answered | Instrumented phase0 re-run states why `confluence_page_title` is null |
| Model derived, not guessed | Registry test: `qa-spine-resolver`→`sonnet`, `qa-xf-auditor`→`claude-sonnet-4-6`, `qa-reviewer`→`inherited`; unsourced fields render `unmeasurable` **with a reason** |
| Reducer deterministic | Same trace → byte-identical `run_report.json` twice |
| Mid-flight visible | A run with `finalized_at:null` and a fresh trace tail lists as `in_progress` with `not_yet_evaluated` completeness; a stale one lists as `abandoned` |
| Eligibility floor works | A run below the configured version is excluded from metric views but still listed |
| Prune is safe | `prune` refuses the latest run and refuses an unfinalized run |
| Annotation persists + orphans | Feature-scoped annotation survives a simulated re-run; a changed `campaign_<hash>` reports **orphaned**, not dropped; concurrent two-branch append merges under `merge=union` |
| Every phase visible | L2 renders all 14 phases incl. passed/skipped/not-run; phase4c shows `drafting_mode: legacy` |
| Artifacts render inline | L3 returns a requested artifact's real bytes; served sha matches disk |
| Tags are code, not LLM | Tag registry byte-identical across two runs on one input; no LLM client imported in any tag/metric/gate path |
| Ratchet holds **and runs** | Remove one trace call → ratchet fails, demonstrated; and the chosen trigger demonstrably invokes it |
| Findings closed | Each workbook evidence command re-run with output shown |
| No regression | `npm test` green (417 qpo + 95 lib). Per `reference_qa_skills_false_test_failures`, mass failures here are usually env (stale `node_modules`, missing `_catalog.json`) — verify before blaming the change. |

---

## Out of scope (required)

- **Wiring qa-browser-test.** Adapter interface + stub only.
- **Campaign execution progress.** All campaigns are `pending` in the planner; status transitions
  belong to qa-browser-test.
- **Recovering runs already overwritten.** Gone.
- **Event backfill from mtimes.** Cut — see decision 9. Historical dirs are migrated, not reconstructed.
- **Run-vs-run deltas, trend lines, sparklines.** Cut from v1 — n=2 with no comparability data.
- **Any LLM-authored dashboard element**, including rev-2's L1 narrative.
- **Subagent receipts.** Cut — model is code-derivable; the rest renders `unmeasurable`.
- **Archive compress/delete UI and soft-cap banner.** Cut — read-only gauge + CLI `prune`.
- **Automatic archive pruning.** Explicitly rejected. Never a reaper.
- **Changing what any phase computes.** Trace observes; it does not alter plans or verdicts.
- **Dashboard as a control plane.** No re-running phases, editing run state, or approving gates.
  Its one write path is annotations.
- **Auth / multi-user / hosting.** Localhost operator tool.
- **Replacing `cost_events.jsonl` or the cost report.** Left byte-stable — it is the gate's
  independent oracle and must not move.
- **Wall-clock duration as a metric.** Elapsed-including-idle; measures availability, not cost.
- **Metrics beyond the v1 set.** The registry makes additions cheap.
- **Semantic quality gates in the unit suite.** Those go to `lib/eval-harness`.
- **Finding #8** is a design characteristic — eval coverage only.
