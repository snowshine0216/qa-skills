# BCIN-8194 dashboard eyeball — live findings ledger (part 0)

> **Multi-part ledger.** This run's findings are split across
> `2026-07-31-bcin-8194-dashboard-eyeball-findings-<N>.md`, numbered from `-0`, each capped at
> ~800 lines. **Part 0 is the entry point** and carries the run identities, preconditions,
> deviations, and phases 0 → 4a. Later parts continue in phase order and each repeats the run
> identities in its header so it can be read cold. The final part carries the consolidated
> verdict table and the ordered fix list.
>
> Parts: **-0** (this file) — preconditions, phases 0, 0.5, 1, 2, 2.5, 3, 4a;
> checks 3.7 and 3.9; **[-1](2026-07-31-bcin-8194-dashboard-eyeball-findings-1.md)** —
> phase 4c and retained phase-4a findings; **[-2, consolidated](2026-07-31-bcin-8194-dashboard-eyeball-findings-2.md)** —
> phases 4b–7, every finding, severity/owner grouping, ordered fixes, and the revised rerun
> sequence.

**Started:** 2026-07-31
**Brief:** [`docs/prompts/bcin-8194-annotation-fixes/dashboard-eyeball.md`](../prompts/bcin-8194-annotation-fixes/dashboard-eyeball.md)
**Worktree:** `.claude/worktrees/qa-orchestrator-wiki-phase7-e15f15` — DO NOT DELETE

## Run identities

| Arm | Mode | Run id | Status |
|---|---|---|---|
| A | exhaustive, live evidence, `--as-of 2026-07-19` | `20260731T052706Z-a69402a8` | blocked before Phase 7 promotion |
| B | legacy, `--reuse-evidence-from <A>`, `--as-of 2026-07-19` | — | deferred until fixes + fresh Arm A |

Dashboard: `http://127.0.0.1:4320/#qa-plan-orchestrator/BCIN-8194/20260731T052706Z-a69402a8`
(port 4317, the operator's usual instance, had no listener at run start; 4318 was
occupied by an unrelated long-running server, so 4320 was minted for this run.)

## Preconditions verified before the run

- **Backtest cutoff holds.** `backtestCutoffProbe.mjs BCIN-8194 --as-of 2026-07-19
  --expect-excluded BCIN-9138,BCIN-9165,DOC-832` → exit 0, `status: ok`, 5 keys retained,
  excluded exactly the three expected. Probe output pasted in the session log.
- **Worktree was 9 commits behind `origin/main`** and lacked the backtest fix entirely.
  Merged `origin/main` (through `5c50ea70`, PR #571) before starting; this also brought
  `e38a1fda`, which rewrites check 3.7's fixture instruction. The pre-merge copy of the
  brief did not mention `--as-of` at all.
- **Credentials resolve from the worktree** — `lib/env.mjs` deliberately reads the main
  worktree root's shared `.env` (33 keys). No `.env` copy was needed.
- **Runs are written to the MAIN checkout's output tree**, not the worktree's
  (`runStateIO.mjs` resolves the main root on purpose — "three worktrees hold stranded
  runs that die with the worktree"). So the brief's relative Figma path is valid as
  written; the request file names the absolute path, which is equivalent and unambiguous.

## Deviations from the brief, and why

1. **An abandoned run was archived to unblock a fresh Arm A.**
   `20260727T111947Z-b9510658` (`finalized_at: null`, last activity 2026-07-28 05:07,
   halted at phase 5a, `drafting_mode: legacy`) refused a fresh start. It is not the
   pilot under analysis (that is the finalized `20260728T034041Z-020d2b9d`). Moved intact
   to `output/qa-plan-orchestrator/BCIN-8194/archived-runs/20260727T111947Z-b9510658`
   (8.8M preserved) **on operator instruction**. Reversible with a single `mv`.
   `FQPO_RUN_DIR` was rejected as the workaround because it returns `action: 'override'`
   with `runId: ''`, which would likely break Arm B's `--reuse-evidence-from`.
2. **Request file names the Figma directory by absolute path** rather than the brief's
   repo-relative one. Equivalent target, 12 PNGs confirmed present.

---

## Phase 0 — runtime setup

Verdict: **2 PASS, 2 FINDINGS.**

Facts: `disposition: closed_clean`, `errors_recorded: 0`, `steps_ok: 4`, duration 5.18s.
All four steps `ok` — `design_ingestion` (from the persisted shard, decided by xuyin),
`jira_feature_summary` (resolved live from `strategyagile.atlassian.net`),
`confluence_page_title` (resolved live from `microstrategy.atlassian.net/wiki`),
`wiki_knowledge_retrieval` (5 articles). Both credential lookups genuinely resolved, and
against two different hosts — Stage 2's fix is working on the happy path.

**Check 1 — inputs saved and shown? PASS.** `task.json` and `run.json` both render as
inputs with bytes and sha256, both `present: true`. Phase 0 dispatches no drafting agent,
so no prompt/manifest pair is owed.

**Check 2 — raw prompt (here: the retrieval query) on disk? PASS.** `wiki_query_texts`
holds three texts, and is materially richer than the bare Jira key:
`["BCIN-8194", "Allow to create snapshot subscriptions with the option to enable or
disable email notifications", "BCIN-8194; Allow to create snapshot subscriptions…"]`.
Enrichment did not degrade. `operator_request` is captured with sha256
`59f9f42f…62313`.

**Check 3 — declared artifacts saved, shown, browsable? FINDING (declaration).**
Phase 0 declares **2** outputs (`task.json`, `run.json`); the page renders exactly those;
but phase 0 wrote **7** files. Five are undeclared and therefore invisible on the page:

| Undeclared file | Bytes | Why it matters |
|---|---|---|
| `context/wiki_knowledge_BCIN-8194.md` | 46,750 | The retrieval artifact. Phase 3 is *gated* on dispositioning exactly these slugs. |
| `context/runtime_setup_BCIN-8194.json` | 1,717 | The brief's own anchor fact says phase 0 writes this. |
| `context/runtime_setup_BCIN-8194.md` | 1,047 | |
| `context/request_fulfillment_BCIN-8194.json` / `.md` | 3,498 / 1,314 | |
| `context/evidence_state_BCIN-8194.json` | 838 | |
| `context/supporting_issue_request_BCIN-8194.md` | 449 | |

This is the inverse of Gotcha 19: not a declared-but-absent output, but a written-and-
never-declared one. Owner: `scripts/lib/cli/phaseDeclaredIo.mjs`.

**Check 4 — does the page document how the evidence was used? TWO FINDINGS.**

**4a. Retrieval quality — 3 of the 5 retrieved articles matched on stopwords only
(rendering/quality).** This is the exact failure the brief predicted ("a `status: ok`
that is worthless"), and `wiki_knowledge_matches[]` is what makes it falsifiable:

| # | slug | score | matchedTerms | judgment |
|---|---|---|---|---|
| 1 | `snapshot-subscription-email-delivery-facade-…-BCIN-8194` | 21 | bcin-8194, snapshot, **the**, **with**, email | relevant — but it is *this feature's own prior run output* (self-citation) |
| 2 | `language-preference-requires-relogin` | 18 | **to**, **the** | **stopwords only** — ranked 2nd |
| 3 | `capability-matrix-microstrategy-web-history-list-subscript-…` | 16 | to, snapshot, subscriptions, the, or | relevant — the legacy parity reference |
| 4 | `sortable-element-list-…-BCIN-8211` | 12 | **to**, **the** | **stopwords only** — unrelated feature |
| 5 | `capability-matrix-advanced-sort` | 8 | **the** | **a single stopword** — unrelated |

A human picking articles for this feature would have chosen #1 and #3 and stopped.
#2, #4 and #5 scraped in on `to`/`the`, and #2 outranks the genuinely relevant #3.
Because phase 3 must disposition every retrieved slug, three irrelevant articles set
phase 3's agenda. Fix per the brief: score relevance in `lib/wiki-retrieval.mjs`'s tests
rather than assert connectivity — and stopword-filter the term bag. **Do not build that
mid-run.**

Second-order note: #1 being this feature's own prior article is the self-citation loop
that phase 7's `article_already_current:` skip exists to damp — yet it is retrieved at
phase 0 regardless.

**4b. A failed step is counted but never named (rendering).** The page renders steps as a
bare tally — `steps: {ok: 4, failed: 0, skipped: 0}` — and `p.steps` is `[]`. The four
step *names* and their detail strings (which credential resolved, from which URL) exist in
`trace.jsonl` and reach the page as nothing but a number. Confirmed in source rather than
inferred: `recordedErrors = failures.length + Σ attempt.steps.failed`
(`viewModel.mjs:392`) increments the count, while the rendered list
`errors: { recorded: bucket.failures }` (`viewModel.mjs:714`) carries **stage** failures
only. So Stage 2's `missing_env → failed` reclassification would show an operator
"1 error recorded" and `failed: 1`, with no way to learn *which* lookup failed or why.
On this run everything passed, so nothing is currently hidden — but the mechanism that
would hide it is confirmed present. Owner: `lib/run-trace/dashboard/viewModel.mjs`.

---

## Phase 0.5 — UX preflight

Verdict: **FINDINGS (3).** Operator declined the live Figma probe mid-run and directed the
run to use the frames already on disk, so this phase took the
`--allow-provisional-ux` path. What actually happened, in order: probe dispatched →
probe reported `reached: false` → **`HALT_UX_PREFLIGHT` (exit 3)** → probe artifact
archived to `ux_access_probe_pre-decision_*.json` → probe re-dispatched → PROVISIONAL
stamped (`task.provisional: [{kind: "figma-pending"}]`).

**How the page renders all of that: `closed_clean`, 1 attempt, 0 errors recorded.**

**Finding 0.5-a — a halt leaves no trace on the page (rendering).** `trace.jsonl` carries
**four** `stage: open` records for phase0_5 and **one** `close`; the page collapses this to
`attempts: 1`, `disposition: closed_clean`, `is_failure: false`, `errors_recorded: 0`.
The `HALT_UX_PREFLIGHT` is recorded as neither a failed step nor a failed stage, and **no
`halt_phase0_5.md` was written to disk at all** — the halt text went to stderr only. The
brief asks that "the halt document and the failed step should both be visible on the page,
not only in the terminal"; here neither exists. (Note the validation-failure protocol that
writes `halt_<phase>.md` covers post-validation failures; the 0.5 gate halt is not in that
class — which is itself the gap.)

**Finding 0.5-b — the PROVISIONAL stamp is not recorded as a step, and the page cannot
tell you the run is provisional (declaration + rendering).** The four steps phase 0.5 does
record are pure bookkeeping (`prompt_sidecar`, `spawn_pause`, ×2 dispatches). Nothing
records the decision that the run was degraded to provisional. Searching the whole
dashboard payload: `figma-pending` **does not appear anywhere**. What does appear is the
run-level `flags` array containing `--allow-provisional-ux` — but that says the operator
*passed the escape hatch*, not that it *fired*. Those are different facts, and the
2026-07-28 pilot is the proof: it passed the same flag and finished with `provisional: []`.
A reader of this page cannot distinguish the two runs. This generalizes the brief's
predicted `no --figma-url` finding to the path that actually degrades the plan.

**Finding 0.5-c — flag VALUES are not surfaced (rendering).** `run.flags` lists flag names
only: `["--allow-provisional-ux", "--as-of", "--dry-run", "--figma-url", "--request-file"]`.
The cutoff date `2026-07-19` — the single fact that determines whether this backtest is
comparable to anything — reaches the page only inside an env blob in the invocation
params. For a backtest run that is thin surfacing.

**Confirmed working:** `run.git_sha` is `47d5a85b…` (the merged backtest fix) and
`version` is `0.15.81.0`, so the page does prove which code produced the run.

### Operational gotcha worth carrying (not a defect)

**`run.sh` flags are per-invocation and `--resume` does not inherit them.** A bare
`--resume` ran with `dry_run=no` and no `--allow-provisional-ux`, which both re-armed the
halt and (had it reached phase 7) would have sent the real Feishu notification on a
verification run. Because `--as-of` is only stamped into `task.backtest` at *first phase-1
entry*, a resume before that point silently drops backtest mode too. **Every resume in
this run carries the full flag set.**

---

## Phase 1 — evidence gathering (4 of 5 legs complete)

`PHASE_1_BACKTEST_CUTOFF` fired correctly: excluded exactly `BCIN-9138`, `BCIN-9165`,
`DOC-832`, and `task.backtest` is stamped `{as_of: "2026-07-19", exclude_defects: false}`.
`context/backtest_cutoff_BCIN-8194.{json,md}` both written.

**Working well (record as PASS):**
- **The `## Linked Key Inventory` table is excellent** — 11 rows, and it carries an
  `excluded` column marking exactly the three post-cutoff keys `yes`. Stage 3 step 3's
  requirement is doing its job.
- **The confluence fetch protocol held.** The agent used `--format markdown` (not the lossy
  default `text`) and explicitly verified zero `^(typescript|json|bash…)wide\d+$`
  collapsed-code-block lines before writing — on the exact page that previously produced
  `typescriptwide1800`. Stage 3 step 2 confirmed working live. 40 testable contracts
  extracted (CT1–CT40).
- The GitHub prompt's backtest block is precise and well-reasoned — it names the three
  excluded keys, revokes the floor-not-ceiling licence for them "and for no others", still
  demands a `## Keys Searched` row for each, and correctly keeps a change reachable from
  both an excluded and a retained key ("the exclusion is on the key as a discovery route,
  not on the code").

**Finding 1-a — the request miner extracts a bogus issue key from a filesystem path
(declaration/input).** `task.supporting_issue_keys` is `["T011413Z-6"]`, regexed out of the
run-id timestamp `20260717**T011413Z-6**d796d22` inside the Figma path in the request file.
This cost a full subagent dispatch. Confirmed live by that agent: `jira issue view
T011413Z-6` → `404 Not Found`, `key = T011413Z-6` → no result. It wrote three
"could not be filled — here's why" artifacts rather than fabricating.
**The brief itself instructs operators to name that directory in the request file, so
anyone following the brief reproduces this** — the relative path contains the same run id.
Related precedent: Stage 3 step 3 already fixed this class for the inventory scan (reads a
table's `key` COLUMN rather than regexing, because `TC-4`/`AC1`/`11.6.0800.00197` all match
a naive key pattern) — the *request* miner still regexes free text naively.

**Finding 1-b — `--as-of` is a KEY-level cutoff only, and real look-ahead leaks past it
(design).** Two independent leaks, both surfaced by the jira agent:
1. **BCIN-8194's own Description field embeds a post-cutoff "QA Summary" added 2026-07-27**,
   documenting completed test execution and two resolved defects. The feature ticket's own
   body hands the planner the answer key. The agent flagged it inside a `## Backtest Note`
   / "POST-CUTOFF CONTENT" callout rather than dropping it (the task requires the full
   description), but the text is in the evidence.
2. **Retained keys carry comments and PR-merge activity dated after 2026-07-19** (e.g.
   BCIN-9107, BCDA-10608), digested normally per the task's "every key not named is
   digested as normal" rule.
   `--as-of` excludes post-cutoff *keys*; it does not filter post-cutoff *content on
   retained keys*. Worth recording against the backtest design, not fixed here.

**Finding 1-c — the brief's own claim about provisional + frames is false as implemented
(documentation/design).** The brief states: "`--allow-provisional-ux` … stamps the run
provisional and proceeds instead of halting at exit 3, **and phase 1 still reads your
frames**." It does not. Under provisional, the figma family's prompt requires a
deferred-evidence-only artifact and forbids describing frames the agent did not itself
capture. The agent confirmed the 12 PNGs exist (via `ls`) and then deliberately declined to
fold them in, for three stated reasons: its authoritative task file forbids describing
frames it did not capture; the `--refine` arrival recognizer only inspects *this* run's
`context/`, so citing another run's files would misattribute provenance without clearing
`figma-pending`; and citing them while labelling the run PROVISIONAL is internally
inconsistent. It documented the conflict inside `figma_metadata_BCIN-8194.md` itself.
**Consequence for this run: no UX claim is cited by PNG filename**, contrary to the
request file's explicit instruction. The agent's reasoning is sound — the brief is wrong.

**Finding 1-d — the retained key set is not in the dispatch prompt, only the excluded set
(declaration).** At dispatch the GitHub prompt names `BCIN-8194` (22×) and the three
excluded keys (1× each); `BCDA-10608`, `BCDS-3814`, `BCIN-7815`, `BCIN-9107` appear
nowhere. By design the agent takes the real set from `jira_related_issues_*.md` ("floor,
not ceiling") — but that file is written by a **sibling agent in the same parallel
fan-out**, so at dispatch time it does not exist. The asymmetry is the point: the backtest
resolver plainly knows the whole tree (it enumerated all three excluded keys from it), yet
the *positive* list is left to a race. Recall for check 3.7 depends on it.
**Mitigation taken:** the orchestrator sequenced the jira leg ahead of the GitHub leg
rather than dispatching all five at once (SKILL.md says the five *can* run in parallel —
permission, not obligation). No code or artifact was modified. Recorded so the run's recall
number is not read as if it came from the unsequenced path.

### GitHub leg — complete

18 distinct change ids (17 merged, 1 open with a merged duplicate), 18 `.patch` files,
`Evidence-Status: available`, across biweb / admin-rest / web-dossier / workstation-ds /
productstrings / server / android-dossier / dossier-mobile. The agent read the key set live
from the `## Linked Key Inventory` rather than the dispatch floor, and gave each excluded
key its own `searched=no, source=backtest_excluded` row.

It also independently re-confirmed EYE check 3.8's earlier finding: `productstrings#16260`
and `#16262` add the identical string (id 1193, "Snapshot") to the identical file six
minutes apart, and only `#16262` merged. `#16260` got an `open` row marked "not evidence"
naming its merged duplicate.

---

## CHECK 3.9 — a raw `.patch` renders readably. **PASS.**

First `.patch` any run has ever emitted, so this is the first live exercise of Stage 1's
addition of `.diff`/`.patch` to the server's `TEXTUAL` set. Served through the real
dashboard at `/api/artifact`:

```
HTTP/1.1 200 OK
content-type: text/plain; charset=utf-8      <- renders, does NOT download
x-content-type-options: nosniff
content-length: 81916
x-artifact-sha256: c77cf9c547643b6d0e57491910e35e43bab4e021348adf12b46937d5e63bc059
```

No `content-disposition: attachment`. All 81,916 bytes served, and the served sha256 is
byte-identical to the file on disk. Body renders as a readable git patch — `From`/`Subject`
headers, the file table, and `diff --git` hunks.

Minor observation, cosmetic: `x-content-type-options: nosniff` is emitted **twice** in the
response headers. Harmless, but it suggests the header is set in two places.

---

## CHECK 3.7 — recall against the backtest golden. **CUTOFF HELD; 18/19, and the one gap is a FIXTURE defect, not a run regression.**

```
mode: backtest | goldenCount: 19 | foundCount: 18
LEAKED (cutoff failure): none          <- the result that matters
MISSING:                 PR-24100
extra:                   none
```

**`leaked: none` is the headline.** `PR-23950` and `PR-23969` — the two ids the pilot
reached only through `BCIN-9138` — were NOT rediscovered. The exclusion held end to end.
Better still, the agent *did* encounter all three post-cutoff PRs named in BCIN-8194's own
post-cutoff QA-summary table (`web-dossier#23950`, `#23969`, `react-report-editor#1612`)
and deliberately refused them traceability rows, reasoning that the "reachable from a
retained key too" exception is aimed at genuinely dual-purpose changes, not at a
post-cutoff retrospective mention. That is the leak of finding 1-b being caught by agent
judgment rather than by the mechanism.

**The missing `PR-24100` is the golden fixture's error, not this run's.** Traced to source:

- In the pilot's traceability table, `PR-24100`'s `jira_key` attribution is **`BCIN-9168`**,
  annotated there as "defect on this surface; **no Jira parent link** — associated by code
  adjacency to `SubscriptionDeliveryType.tsx`, not by a parent/child relation".
- **`BCIN-9168` was created 2026-07-21** (verified live: Defect, `0 linked`), two days after
  the cutoff.
- So `PR-24100` is reachable only through a post-cutoff issue and is unreachable by design
  under `--as-of 2026-07-19` — exactly like `PR-23950`/`PR-23969`.
- The fixture kept it because its derivation rule only scanned for the three **tree** keys
  (`BCIN-9138`, `BCIN-9165`, `DOC-832`). `BCIN-9168` has no parent link, so it is not a tree
  member, the cutoff probe never enumerates it, and the derivation never considered it.
- This run never mentions `PR-24100` or `BCIN-9168` anywhere — it never discovered it,
  which is correct.

**Finding 3.7-a — the backtest cutoff has a third leak channel: code-adjacency
association (design + fixture).** The `--as-of` fix closes tree membership. It cannot close
evidence reached by associating a non-tree defect through code adjacency, because such an
issue is never enumerated. The pilot used exactly that route for `PR-24100`.
**Per the brief's own rule the fixture was NOT edited** ("do not 'fix' that by editing the
live fixture… a non-zero exit means the cutoff needs re-deciding, not that the expectation
should be edited to match"). The operator's call is whether
`github_change_set_BCIN-8194.backtest.golden.json` should drop to **18** ids with
`excluded_by_key` gaining `"PR-24100": "BCIN-9168"`.

**Net 3.7 verdict: PASS on the property under test** (no leak; every id reachable under the
cutoff was rediscovered), with one fixture defect recorded.

---

## Phase 2 — artifact index

Verdict: **PASS.** Declares exactly one output, `context/artifact_lookup_BCIN-8194.md`, present.
2 declared inputs, both present. Nothing to report.

---

## Phase 2.5 — coverage spine

Took **three resolver rounds**. Each round is recorded below because the sequence is the finding.

### Round 1 → HALT_COLLAPSE_UNCONFIRMED (exit 8)

The gate did its job. Two new collapse proposals, neither matching a shard key.

**Check "is the halt document reachable FROM THE DASHBOARD?" — PASS**, and it is the sharp
contrast with finding 0.5-a:

| | phase 0.5 halt | phase 2.5 collapse halt |
|---|---|---|
| halt doc on disk | **none** | `halt_phase2_5_collapse.md`, 3488 B |
| served by `/api/artifact` | n/a | **HTTP 200** |
| in dashboard payload | no | **yes** |
| phase disposition | `closed_clean` | **`failed`, `is_failure: true`** |
| `errors_recorded` | 0 | **1** |

Same run, same page, two halts — one fully legible, one invisible. The collapse gate is the
model; phase 0.5 is the gap.

**EYE check 6.7's fix confirmed working live.** Every collapsed member renders
`claimed mechanism: shared-path — the two run the same code; check the cited change touches ONE
path, not two`. That gloss is what made the next finding findable.

**Finding 2.5-a — a resolver collapse claim was FALSE, and the diff disproved it (evidence
quality, not a pipeline defect).** Proposal 1 wanted to keep "FTP" and stop testing "File",
claiming they "share the identical `disabled: !hasWebScheduleXPrivilege` code path". The real
diff (`github_raw_diff_BCIN-8194/PR-23871.patch`) shows **two separate `if` blocks**, two
different privilege flags (`hasWebScheduleFilePrivilege` / `hasWebScheduleFTPPrivilege`), two
feature tags (`FT.LIBRARY_SUBSCRIPTION_FILE_OPTION` / `..._FTP_OPTION`) and two message ids
(3352 / 3332). CT10 itself names both privileges and its oracle says "the **corresponding**
privilege". There is no shared `X`. Accepting it would have deleted all coverage of the File
privilege gate — precisely what the operator's request file says they care most about.
**Operator ruled `reject`.** Proposal 2 (filter-array siblings Alert/Mobile/FTP → File) was
verified as a genuine shared static-array path and ruled `accept`, with the condition that
CT21/CT22's ordering claim survive as its own unit.
*This is the gate working exactly as designed — the resolver marked the claim
`[resolver's claim: verified]` and it was wrong, which is why confidence signals are refused.*

**Finding 2.5-b — the ask-once guarantee is only as stable as the resolver's naming
(design).** The shard already held `subscription-type-selector-options:delivery-type-privilege-gated-item
= accept` from the 2026-07-30 backfill — substantively the same File/FTP question. This run
proposed it under `subscription-delivery-type-selector-options:unaffected-sibling-delivery-option`
— different dimension name, different class name, so no key match, so it halted again. Exact-key
matching is deliberate and load-bearing (Stage 6 pinned it four ways), but the consequence is
that "asked ONCE per collapse, ever" holds only if the resolver's vocabulary is stable between
runs. It was not, across two runs of the same feature.

### Round 2 → the `rejected` partition, and a broken remedy

**Finding 2.5-c — the `rejected` remedy is not wired end to end (HIGH VALUE).** Stage 6's
deviation #1 added `rejected` as a third partition whose remedy is "RE-RESOLVE the spine — delete
`coverage_spine.json` and `--resume`, **so the resolver runs again with the recorded decision in
force**." Nothing puts it in force. Measured, not inferred: the re-dispatch prompt is
**byte-for-byte identical** to the first (`diff` clean, both 13128 bytes), and neither prompt
contains the string `unaffected-sibling-delivery-option`, `collapse-map`, or any prior-decision
language at all. The resolver is re-run blind, will propose the same collapse from the same
evidence, and halts again — a loop costing a ~120–170k-token dispatch per cycle. The `accept`
path works because the *gate* reads the shard; the `reject` path depends on the *resolver*
changing its mind, and nothing tells it to.
**Orchestrator compensation:** the rejection was injected into the dispatch prompt by hand, which
is what the missing wiring would do. No code changed. Round 3 then produced File and FTP as
independent representatives in their own singleton classes.

### Round 3 → PHASE_2_5_INVALID_SPINE, and a confirmed validator bug

Post-validation rejected the spine with 15 errors: 10 representatives lacking a typed
observability contract, and 5 taxonomy axes "neither mechanically covered nor disposed".

**Finding 2.5-d — a post-validation failure wrote NO feedback artifacts.** The documented
validation-failure repair protocol says a failure writes `context/validator_feedback_<phase>_<KEY>.md`,
`context/<phase>_round_feedback.md` and `halt_<phase>.md`. For `PHASE_2_5_INVALID_SPINE`
**none of the three exist on disk** — the 15 errors went to stderr only. Same class as
finding 0.5-a: an operator reading the page sees a failed phase with no readable account of why.

**Finding 2.5-e — CONFIRMED BUG in `spineTaxonomyCoverage.mjs`: valid taxonomy dispositions are
silently ignored (declaration/validation).** The spine carried four well-formed disposition rows
whose `axis` used the human-readable heading (`"Data types"`), which the module's own comment at
line 13-14 says is supposed to join the canonical id: *"strip a single trailing plural 's' so
'Data types' joins TAXONOMY_AXES id 'data-type'"*. That helper (`normalizeHeading`) IS applied in
`resolveAxisValues`, and is NOT applied in `taxonomyErrors`:

```js
// line 110 — builds the set from the RAW axis string
const disposedAxes = new Set(dispRows.filter(...).map((r) => r.axis))
// line 113 — looks it up with the canonical kebab id
if (coverage[axis] || disposedAxes.has(axis)) continue
```

Proven by execution:
```
normalizeHeading("Data types") -> "datatype"   normalizeHeading("data-type") -> "datatype"
disposedAxes contents: [ 'Data types' ]
disposedAxes.has("data-type")            -> false     <-- the live behaviour
fixed.has(normalizeHeading("data-type")) -> true      <-- with the normalizer applied
```
So a correctly-authored disposition never counts, and the error message then instructs the author
to "add a taxonomy_dispositions row" they have already written — actively misleading.
**Fix:** apply `normalizeHeading` on both sides at lines 110 and 113.
**Not fixed mid-run**; the resolver was instructed to emit kebab-case ids, which is the canonical
vocabulary regardless.

Secondary discovery from the repair round, worth keeping: a `covered` disposition is **not**
satisfied by the row alone — `computeAxisCoverage` also requires an exact normalized-string match
between a dimension value and one of the axis's own value fragments. `settings-persistence` was
made genuinely covered by grounding a real value (`"changed setting persisted across reopen"`,
from CT26) rather than by asserting the row.

**Round 3 outcome: `PHASE_2_5_COMPLETE`.** Final spine: 26 dimensions, 5 interactions, 8
platform-matrix entries, 9 unconfirmed rows, 5 taxonomy dispositions, every representative
carrying a grounded typed observability contract.

---

## Phase 3 — coverage mapping (in flight)

**Finding 3-a (advisory, recorded at dispatch).** Phase 3 logged:
`PHASE_3_ADVISORY: jira_related_issues_*.md present but extractAnalogGateCandidates yielded 0 rows
— check file format`. The same file's `## Linked Key Inventory` table was parsed successfully by
the phase-1 GitHub agent, so the artifact is not malformed in general — `extractAnalogGateCandidates`
expects a shape this jira agent did not emit. Recorded rather than chased.

### Phase 3 — outcome

**PASS on every gate, with executed proof pasted by the agent:**
```
validateCoverageLedger:        {"ok":true,"failures":[],"warnings":[],"missingCandidates":[]}
validatePriorKnowledgeApplied: {"ok":true,"failures":[],"warnings":[]}
assertPhase3RiskVectors:       RISK GATE: PASS
```
Ledger: 34 candidates (C1–C34, 0 orphans), 75 scenario units (S1–S75, all referenced), 8 AC rows,
26 change-impact rows, 26 risk vectors spanning all seven kinds, 12 core capability families,
11 entry points. All 26 spine dimensions and all 5 interactions became candidate rows; 3 of the 9
`unconfirmed` rows were promoted to testable candidates and the other 6 carry explicit dispositions
rather than vanishing. No `unsatisfiable_risk_coordinates_*.json` was emitted.

**The wiki-retrieval finding (4a) propagated exactly as predicted, and phase 3 handled it
honestly.** Told to disposition all five slugs on their merits, the mapper **dismissed** the two
pure-stopword matches (`sortable-element-list-…BCIN-8211`, `capability-matrix-advanced-sort`) as
sharing "no surface, control, or contract with this feature"; **applied**
`capability-matrix-microstrategy-web-history-list-subscript-…` as the genuine parity reference;
applied this feature's own prior article only where it agrees with CT3/CT39/CT40; and applied
`language-preference-requires-relogin` with an explicit caveat that the retrieval match was
spurious but one durable fact from it (a language change needs sign-out/sign-in) is a real
precondition it used. That is the right behaviour — the gate forces disposition, and dismissal on
the merits is a legitimate verdict. **It also confirms the cost of finding 4a**: three of the five
slugs consumed reviewer attention and two produced nothing.

Also worth recording: the mapper caught an error in this ledger's own earlier draft (it said the
spine carries 6 taxonomy dispositions; the file has 5) and used the 5 actually on disk rather than
inventing a sixth. Corrected above.

Four contradictions were recorded in the risk matrix, each pointing at a covering risk — notably
AC-7 reading as unconditional while PR-3814 gates the mobile toggle on server version, and
CT16/CT17 requiring the setting be omitted when notification is enabled while PR-3812 writes it
unconditionally. PR-16260 is dispositioned `no_qa_impact` (open, superseded by PR-16262), which is
the 3.8 duplicate-PR finding being handled correctly downstream.

---

## Phase 4a — subcategory draft (exhaustive, 6 shards)

**`task.drafting_mode: exhaustive` stamped by `postValidatePhase3` on the resume** — not at agent
completion, which is worth knowing: checking `task.json` between the agent finishing and the next
`--resume` shows `undefined` and looks like the flag failed.

**Check "is the drafting-mode stamp visible anywhere?" — PASS.** It renders on the dashboard among
the phase invocation params: `{"key":"drafting_mode","value":"exhaustive"}`, alongside
`current_phase` and `feature_type`.

**Exhaustive sharding confirmed working:** 6 parallel `qa-subcategory-drafter` dispatches, one per
ledger section part (`scenario-units-part-1-of-6` … `part-6-of-6`), each with its own output file.
This is the behaviour the brief says legacy mode does not have.

**Finding 4a-a — the phase-4a manifest is named for phase 1 (cosmetic/naming).** Phase 4a emitted
its manifest to `drafts/.orch-phase1-manifest.json` — a phase-4a fan-out written under a filename
naming phase**1**. The phase-1 manifest of the same run lives at the run-dir root as
`.orch-phase1-manifest.json`, so the two do not collide today only because they sit in different
directories. An operator grepping for the phase-1 manifest finds two files with the same basename
holding different phases' dispatches. Every other phase writes `.orch-<phase>-…-manifest.json`.

**Finding 4a-b — sharded 4a fragments cannot carry a `## Usage` block, so per-shard cost is
unattributable in exhaustive mode (cost/telemetry).** Shard 4 declined to append the `## Usage`
section and explained why: a bare `## Usage` H2 inside a *fragment* would be assembled into the
final plan as a scenario-less subcategory. It reported its numbers out-of-band instead. That
reasoning is correct, and it means the cost tracker — which SKILL.md says "relies on [the Usage
section] to reconcile usage" — has no in-file source for any sharded 4a dispatch. Two shards also
noted that exact per-call token meters are not exposed to them, so what they can report is a
character-derived estimate either way. Exhaustive mode multiplies this by the shard count.

---

## METHODOLOGY CORRECTION — the brief's plan-comparison recipe miscounts scenarios

**This is the most consequential finding for the exhaustive-vs-legacy deliverable, and it had to
be caught before the arms were compared.**

The brief's recipe is:

```bash
printf "%s  scen=%s Iterates=%s AppliesTo=%s bytes=%s\n" "$f" \
  "$(grep -c '^### ' $f)" "$(grep -c 'Iterates:' $f)" "$(grep -c 'Applies to:' $f)" "$(wc -c < $f)"
```

and it cites BCIN-8337 exhaustive at **28 / 48 / 77** against its sibling round's **9 / 0 / 54**.

**`grep -c '^### '` does not count scenarios.** Verified against three real plans: in
`qa_plan_final.md` the `### ` headings are Pre-Requisites fixture subsections and Common Setup
blocks — in the pilot, `### Test Content Objects`, `### Test Subscriptions`, `### Test Users`,
`### CS-1`, `### CS-2`; in BCIN-8337 exhaustive, `### Test Reports`, `### FX-su-p3-ColMetric-Base`,
`### FX-su-p3-SortModes`, `### CS-su-p1-1`. Not one is a scenario.

**A scenario is an asterisk bullet carrying a priority tag**, e.g.
`        * <P0> [AC1] Snapshot is offered as a standalone delivery type beside Email and survives
save and reopen`, with its `Applies to:` and `Iterates:` leaves indented beneath it. The correct
count is `grep -cE '^[[:space:]]*\* <P[0-9]'`.

Re-measured with the corrected metric:

| plan | scen (corrected) | Iterates | Applies to | `###` (what the brief counted) | bytes |
|---|---|---|---|---|---|
| BCIN-8194 pilot (legacy) | **81** | 39 | 81 | 13 | 100,787 |
| BCIN-8337 **exhaustive** | **77** | 48 | 77 | 28 | 64,950 |
| BCIN-8337 `-r2` (same run, later round) | **56** | 0 | 54 | 9 | 49,866 |
| BCIN-8337 earlier run | **76** | 0 | 0 | 5 | 60,667 |

Consequences, in order of importance:

1. **The brief's "28 scenarios vs 9" is really 77 vs 56.** The direction survives; the magnitude
   does not. A ~3.1× gap becomes ~1.4×.
2. **The `###` column is structurally biased TOWARD the exhaustive arm.** Sharded 4a mints
   shard-unique fixture and common-setup ids per shard (`FX-su-p3-*`, `CS-su-p4-N`, `CS-su-p5-N` —
   this run's shards are doing exactly that, by design, to avoid `HALT_PHASE4A_SHARD_COLLISION`).
   More shards therefore mean more `### ` headings **for reasons that have nothing to do with
   coverage**. The metric that was supposed to demonstrate the flag's benefit partly measures the
   flag's sharding.
3. **`Iterates:` is untouched and remains the honest signal** — 48 vs 0 stands, and the brief is
   right that it is the number that matters most: it is the per-value coverage carrier, and zero
   of it means every value on a dimension folded into one prose sentence.
4. `Applies to:` (77 vs 54) was cited correctly and needs no revision.

**Arm A vs Arm B will be reported with the corrected `scen` metric, with the raw `###` count shown
beside it and labelled as fixtures + common-setup so the two are never conflated again.**
The brief's recipe should be corrected in
`docs/prompts/bcin-8194-annotation-fixes/dashboard-eyeball.md`, and the ADR 0021 citation of
"28 scenarios" re-checked against the same correction.

Note also `scen` and `Applies to:` coincide exactly on three of the four plans (81/81, 77/77,
76/0 is the pre-contract run) because each scenario carries one `Applies to:` leaf; `-r2` is
56/54, so the identity is near but not guaranteed. In the 4a shard fragments the identity is
exact — shard 3 = 22 scenarios / 22 `Iterates:` / 22 `Applies to:`, shard 4 = 18/18/18.

### Phase 4a round 1 — assembly failed post-validation

The six shards produced **122 candidate scenarios** (18 + 24 + 22 + 18 + 12 + 28), with
`scen == Iterates: == Applies to:` exactly in every fragment. Assembly then failed with three
classes of error.

**Finding 4a-c — a whole-document unanchored regex means one shard fails the whole assembly
(validation design).** `validateExecutableSteps`
(`scripts/lib/reviewContracts/executableStepsContract.mjs:47-51`) tests the ENTIRE assembled
document:
```js
if (/setup:/i.test(content))            failures.push('Setup sections are not allowed …')
if (/(Action:|Expected:)/i.test(content)) failures.push('Legacy Action:/Expected: labels …')
```
Attribution of the 30 `Setup:` and 52 `Expected:` occurrences:

| shard | `setup:` | `Action:`/`Expected:` | missing-scenario-layer blocks | verdict |
|---|---|---|---|---|
| 1 | 0 | 0 | 0 | clean |
| 2 | 0 | 0 | 0 | clean |
| 3 | 0 | 22 | 0 | label defect |
| 4 | 18 | 18 | 0 | label defect |
| 5 | 12 | 12 | **all 14** | label + structural |
| 6 | 0 | 0 | 0 | clean |

**This is NOT a prompt/validator contradiction** — an earlier reading of mine that the shard
prompt mandates a structure the validator forbids was wrong, and is corrected here. The prompt
does instruct a `## Common Setup` section with `### CS-su-pN-N` blocks (task file line 49), and
that is fine: the heading carries no colon, so it does not match `/setup:/i`. Shards 1, 2 and 6
used it and passed. What fails is a literal `- Setup:` / `- Expected:` LABEL on a step line, which
the XMindMark step structure replaces.

The real signal is **which shards self-validated**: shards 1, 2 and 6 each ran the repo's own
contract modules against their fragment before returning (shard 2 reported
`validateExecutableSteps → {ok: true, failures: []}`, shard 1 reported `has /setup:/i ? false`)
and all three were clean. Shards 3, 4 and 5 ran only bespoke greps and all three failed. The
lesson is about the dispatch prompt, not the agents: telling a drafter to run the actual validator
is what separated pass from fail, 3-for-3 both ways.

Because the regex is unanchored and whole-document, **one shard's label sinks all six** — 122
scenarios' worth of work archived over 82 label occurrences in three files.

**Finding 4a-d — the validation-repair protocol WORKS at phase 4a, which localizes findings
2.5-c and 2.5-d.** Everything SKILL.md documents actually happened here:

| artifact | phase 4a | phase 2.5 spine validation |
|---|---|---|
| `context/validator_feedback_<phase>_<KEY>.md` | **written** (3042 B) | **absent** |
| `context/<phase>_round_feedback.md` | **written** (3075 B) | **absent** |
| `halt_<phase>.md` | **written** (4660 B) | **absent** |
| failed round archived `.rejected-<ts>` | **yes**, all 6 shards | n/a |
| prior-round feedback injected into re-dispatch prompt | **yes** — prompts grew ~9 KB → ~12 KB with a `PRIOR ROUND FEEDBACK` block | **no** — byte-identical re-dispatch |

So the machinery exists and is correct. **Phase 2.5's spine-validation and collapse-rejection
paths simply do not route through it.** That converts 2.5-c and 2.5-d from "a missing feature" into
"two call sites that skip an existing, working mechanism" — a much smaller and better-specified fix.

**Finding 4a-e — the re-dispatch manifest re-lists every shard, not only the missing ones
(efficiency).** After three fragments were restored and three were absent, the re-emitted manifest
still named all six output files. A dispatcher following the loop literally re-runs all six and
pays for three valid fragments again (~360k tokens here). The orchestrator knows which outputs
exist — it is what decides `PHASE_ALREADY_COMPLETE` elsewhere.
**Orchestrator action taken:** the three clean fragments were restored from their `.rejected-*`
archives after verifying each scores 0/0/0 on the three failing checks, and only shards 3, 4 and 5
were re-dispatched. No content was authored by hand.

**Finding 4a-f — the real defect was INDENT DEPTH, and the labels were a symptom
(explanation/prompt).** Shard 4's repair round found that stripping `Setup:`/`Expected:` was not
sufficient, and its diagnosis explains the "missing a scenario layer" errors too. Its first
fragment put subcategories in `## ` headings, which made each `* <P#>` scenario a **top-level,
indent-0** bullet; its action steps then landed at indent 8 and its outcomes at indent 12. But
`validateExecutableSteps` counts action steps only at indent **≥ 12** and expected outcomes only at
indent **≥ 16**. So that fragment was contributing **zero** valid action steps and zero valid
outcomes — the labels were how the agent compensated for a structure that had no room for them.

The shape that passes, as used by shards 1, 2 and 6 and adopted by 4 on repair:

```
indent 0   - <Subcategory name>
indent 4     * <P#> Scenario title
indent 8       - Applies to: / - Iterates: / - Traces: / - From Common Setup CS-su-pN-M, …
indent 12        <action step>
indent 16          <expected outcome, as a leaf, no prefix>
```

Indent 8 also matters for a second reason: it is where `PINNED_METADATA_GRAMMAR_RE` shelters
`Applies to:` / `Iterates:` lines from the implementation-wording lint.

**None of these depths is stated in the shard task file** — the three shards that got it right
inferred it, and the three that got it wrong produced a structurally invalid fragment that then
failed on the surface symptom. A prompt that names the four depths explicitly would have prevented
all 82 label occurrences and all 14 missing-scenario-layer errors. This is the single
highest-leverage fix in phase 4a, and it is a prompt edit under
`scripts/lib/promptDrafting/`, not a code change.

Shard 4 also supplied the missing whole-draft requirement no shard was satisfying —
`missing support trace evidence for supporting_issue_summary_<feature-id>.md` — as a prose note
recording the truthful finding: **the supplied supporting-issue key does not resolve in Jira, so no
supporting-issue history contributes coverage.** That is finding 1-a's bogus `T011413Z-6` key
surfacing a third time, now as a validation requirement the draft must satisfy by citing an
artifact that documents a negative result.

Verified by shard 4 against the real modules, including a simulated assembly of shards 1/2/4/6:
`validateExecutableSteps`, `validatePhase4aSubcategoryDraft` (requireSupportTrace: true),
`validateNoDraftUsageSection`, `validateXMindMarkHierarchy` and `validateVocabulary` all `ok=true`.

**Finding 4a-g — a flush-left Common Setup step is silently reinterpreted as a subcategory
(parser contract, root cause of all 14 "missing a scenario layer" errors).** Shard 5's repair
traced it to `scripts/lib/promptDrafting/phase4aFragmentMerge.mjs`, confirmed in source at
lines 21 and 30-32:

```js
let mode = 'body'   // 'body' | 'prereq' | 'setup'
const isTopLevelBodyBullet = (line) => /^-\s/.test(line)
…
if (mode !== 'body' && isTopLevelBodyBullet(line)) { flush(); mode = 'body' }
```

A column-0 `- ` bullet is the signal that the fragment has RETURNED from `## Common Setup` to the
subcategory body. Shard 5 wrote its `### CS-su-p5-N` steps flush-left, so **every setup step was
flushed out of the setup section and re-read by `nestedBlocks` as a subcategory owning no
scenarios** — one "missing a scenario layer" error per step, which is exactly the 14 observed, and
exactly why every one of them quoted setup prose ("Sign in to…", "Empty or timestamp the mailbox…").

So phase 4a's fragment format carries an **unstated indentation contract**: Common Setup steps must
be indented (4 spaces) under their `### ` heading, because flush-left terminates the section. The
prompt states the `CS-su-pN-M` naming convention in detail — it never states this. Together with
finding 4a-f's four scenario depths, that is one prompt edit fixing both failure classes.

After repair, all six shards are clean and the phase-4a candidate set is **122 scenarios**
(18 + 24 + 22 + 18 + 12 + 28), `setup:` = 0 and `Action:|Expected:` = 0 in every fragment.
Shards 4 and 5 each additionally simulated the assembly through the real
`splitFragment` / `mergeNamedBlocks` / `mergePreRequisiteBlocks` and reported no
`HALT_PHASE4A_SHARD_COLLISION`, no title collisions, and `ok: true` from
`validateExecutableSteps` (shard 5 with the run's real 178-token design vocabulary),
`validatePhase4aSubcategoryDraft`, `validateNoDraftUsageSection`, `validateXMindMarkHierarchy`
and `validateVocabulary`.
