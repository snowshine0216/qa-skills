# Metrics catalog: Stage 1 (draft for approval)

Every metric is one pure function `metric(ledgerRows, filter) → Result`. This file is its
contract: the code and its tests must match it line for line. A metric not listed here does
not exist.

## 1. Global rules (apply to every metric)

| Rule | Definition |
|---|---|
| **Unit** | The thing counted once (a TC, a defect, a PR, a verification). Never an attempt or a rerun |
| **Date** | The date of the AI's action (triage, filing, verification, PR open). The time-span filter uses this date; outcomes that arrive later still count toward it |
| **Settled / pending** | A unit is pending until its truth arrives or its window closes. Pending units are excluded from k and n and shown as a separate count |
| **Rate** | k ÷ n over settled units, with a Wilson 95% CI. n is always shown |
| **Labels** | Jira, any project, issue type Defect. Claim labels: `ai-discovered`, `ai-filed`. Verify labels (SPEC-verify-labels, 2026-11-17): `ai-verify-pass` = pass, `ai-verify-failed` = fail (the AI ran the check and the defect still reproduces: not fixed, environment not up to date, or PR not merged; not genuineness evidence), `ai-verify-blocked` = block (fell back to a person); `ai-verify-not-testable` = not-testable (2026-11-30, SPEC defect-verify-verdicts V1.4: the AI can never verify it; terminal, never retried); legacy `ai-fix-confirmation` = pass, legacy `ai-verify-block` = block. With several, the label added last wins; without dates, not-testable, then fail over block over pass. **Jira settle of a pass** (V1.4, from the defect's stored `status` / `statusCategory`): a reopened pass is `reopened` first, whatever its status; else still in a validation status (`Ready For Validation` or `Validation In Progress`, any case) = `awaiting-owner` (auto-close off); another status whose category is not done = `owner-rejected`; a done status, or a row stored without a category, keeps `window-open` / `held`. `ai-assisted` is shown, never counted as an AI claim. `ai-escaped` = escape |

### Result states: what happens when a metric can't be calculated

| State | When | Dashboard shows |
|---|---|---|
| `ok` | Every required source was read completely in the last refresh | value · k/n · CI |
| `partial` | Computed, but a required source was partial or failed, or some rows failed to parse | value with a **partial** badge and coverage % (for example "84% of days read") |
| `unavailable` | n = 0: nothing to measure in this span or filter | "—, nothing to measure", never 0% |
| `error` | A required source couldn't be read or parsed at all | "Couldn't calculate", plus the reason and a link to the source receipt. The last good value is shown greyed with its date, never as current |
| `later-stage` | The truth needed doesn't exist until a later stage (true recall needs Stage 3 golden sets) | "Stage 3" tag with a one-line reason |

Rows that fail to parse are **quarantined**: they're kept, listed under Data coverage, and
counted against coverage. They are never silently dropped.

## 2. Per-skill scorecard (top of the dashboard)

Each skill, including each Grok bot, gets the same three columns. A cell is a metric id
below, or a reason it's empty.

| Skill | Success | Precision | Recall |
|---|---|---|---|
| Grok Review Bot (triage) *(removed 2026-11-22, replaced by the automation-review row: `areview.coverage`, `areview.prod-precision`, `areview.prod-recall-observed` (SPEC-verify-areview-cost D6))* | `review.coverage` | `review.prod-precision` | `review.prod-recall-observed` |
| Grok Test Bot (hand repro) *(removed 2026-11-22, replaced by the hand-check row: `areviewhand.*` (SPEC-verify-areview-cost D6))* | `hand.conclusive` | `hand.product-precision` | `hand.product-recall-observed` |
| Defect filing (any workflow) | — (filing is the claim; see `defect.count`) | `defect.precision` | — covered by New feature test and Automation review recall (SPEC-stage-3 decision 2; `defect.recall` removed 2026-11-17) |
| Automation fix: automation-review fix folders and direct qa-wdio-fix-jobs runs (the Grok Fix Bot removed 2026-11-22; `fixdirect.*` retired, SPEC-verify-areview-cost D8) | `fix.success` | `fix.precision` | — (success already covers it) |
| qa-test-plan | `plan.approved` | `plan.coverage` precision (generated ÷ generated + noise) | `plan.coverage` recall (generated ÷ expected) |
| qa-test-run | — | `run.detection` precision (found ÷ reported) | `run.detection` observed recall (found ÷ expected defects) |
| qa-wdio-author | `author.merged` | `author.first-ci-green` | `author.contract-coverage` |
| fix-confirmation (verify) | `verify.decided` | `verify.precision` | `verify.coverage` (eligible = defects resolved Done where you are QA owner; approved 2026-11-14) |

Stage 2 adds cost columns to each of these skills except defect filing and fix-confirmation:
`cost.coverage`, `cost.per-success`, `tokens.per-success` and `cost.per-run`, each as
`<metric>:<skill>` (§3 "Cost per success").

Guardrails shown next to the fix rows: `fix.unauthorized`, `fix.false-fix`. Guardrail for the Review Bot → Test Bot
hand-off: `review.unchecked-prod` (owner 2026-11-15). The Grok rows and guardrails were removed 2026-11-22: the guardrails
are `areview.unchecked-prod`, `areview.misclassified`, `areview.fallback`, `fix.false-fix`, `fix.unauthorized`
(SPEC-verify-areview-cost D6, D8).

"Observed recall" counts only misses that surfaced later, so it is an **upper bound** on true
recall. It is labelled that way. Stage 3 (SPEC-stage-3, 2026-11-17) grades New feature test
against escapes instead of hand-written golden sets: `escape.recall` below.

## 3. Metric definitions

Columns: **Unit · Population (n) · Hit (k) · Pending while · Required sources**.

### Grok pipeline

| id | Question | Unit | Population (n) | Hit (k) | Pending while | Sources |
|---|---|---|---|---|---|---|
| `review.coverage` *(removed 2026-11-22, replaced by `areview.coverage` (SPEC-verify-areview-cost D6))* | Did the Review Bot triage every failed TC? | failed TC | failed TCs in the daily summary | TCs with a triage class other than *not assessed* | — | summary JSON |
| `review.prod-precision` *(removed 2026-11-22, replaced by `areview.prod-precision` (SPEC-verify-areview-cost D6))* | When it says *possible prod*, is it product? | TC | TCs whose **first call** is *possible prod*, settled by, in order: your correction, a conclusive hand verdict, a conclusive hand verdict on the same TC from another review day within 7 days before or after (nearest first, the later one on a tie; owner 2026-11-16), a known product issue on the call (the hand report skipped it as `SKIPPED_KNOWN`, or the page was revised to KNOWN: a correct call; owner 2026-11-16), a later hand revision of the review page away from *possible prod* (a false prod call), later product evidence (Fix Bot bounce, or a real Jira defect naming the TC within 30 days), or a script fix of the TC started on or after the call that stayed green 14 days (a false prod call; owner 2026-11-15), or, beside it with the same strength, a `test-changed-only` clearance on the call observed on or after it (automation-review `outcomes.jsonl`; a false prod call; SPEC-scorecard-areview §2, owner 2026-11-18) | hand verdict = product, or later product evidence | none of those yet | summary JSON, review pages, hand reports; clearances when the `areview` source was collected |
| `review.unchecked-prod` *(removed 2026-11-22, replaced by `areview.unchecked-prod` (SPEC-verify-areview-cost D6))* | Guardrail: are possible-prod calls followed up? | possible-prod first call | calls at least 2 days old | still unsettled (no hand verdict on the call or within 7 days, known issue, page revision, later evidence, settling clearance or your answer); lower is better (owner 2026-11-15) | call younger than 2 days | summary JSON, review pages, hand reports, corrections |
| `review.prod-recall-observed` *(removed 2026-11-22, replaced by `areview.prod-recall-observed` (SPEC-verify-areview-cost D6))* | Of product issues found, how many did triage call product? | product issue | product issues found = triage-prod confirmed + misclassified | first call said *possible prod* | — | summary JSON, review pages, hand reports, fix runs, Jira |
| `misclassified` *(removed 2026-11-22, replaced by `areview.misclassified` (SPEC-verify-areview-cost D6))* | Complement of the above, shown as a rate | product issue | same as above | first classed script, false alarm or env (proved by hand flip, a later hand revision of the review page to *possible prod*, Fix Bot bounce, or a Jira defect within 30 days naming the TC or spec) | 30 days after triage for the late-defect proof | same |
| `hand.conclusive` *(removed 2026-11-22, replaced by `areviewhand.conclusive` (SPEC-verify-areview-cost D6))* | Did the hand repro reach a verdict? | hand-checked TC | TCs sent to the Test Bot | verdict product or pass (not BLOCKED, INCONCLUSIVE or ENV HOLD) | — | hand reports |
| `hand.product-precision` *(removed 2026-11-22, replaced by `areviewhand.product-precision` (SPEC-verify-areview-cost D6))* | When the hand repro says product, does Jira agree? | TC | product verdicts whose defect is settled | defect confirmed real | defect open | hand reports, Jira |
| `hand.product-recall-observed` *(removed 2026-11-22, replaced by `areviewhand.product-recall-observed` (SPEC-verify-areview-cost D6))* | Did the hand repro miss product issues? | product issue | hand-checked TCs later proven product | hand said product | 30 days | hand reports, fix runs, Jira |
| `fallback` *(removed 2026-11-22, replaced by `areview.fallback` (SPEC-verify-areview-cost D6))* | How often did the pipeline give up? | failed TC | failed TCs | not assessed, BLOCKED, INCONCLUSIVE or ENV HOLD | — | summary JSON, hand reports |

**automation-review families by origin** ([SPEC-scorecard-areview](../2026-11-18-automation-review/SPEC-scorecard-areview.md)
§3, approved 2026-11-18). The rows above score Grok rows (a pipeline row without `facts.origin` is
Grok). `areview.coverage`, `areview.prod-precision`, `areview.unchecked-prod`,
`areview.prod-recall-observed` and `areview.misclassified` are the same definitions as
`review.coverage`, `review.prod-precision`, `review.unchecked-prod`, `review.prod-recall-observed` and
`misclassified`, over rows with `facts.origin: 'areview'` (since SPEC-areview-metric-fixes ask 1, `areview.coverage` leaves out MultiJob parents, rule `R-NA-MULTIJOB`) (automation-review run folders, sources
`areview-summary` and `areview-hand`); `areviewhand.conclusive`, `areviewhand.product-precision` and
`areviewhand.product-recall-observed` (owner answer 5 to Checkpoint E, 2026-11-19) mirror `hand.conclusive`,
`hand.product-precision` and `hand.product-recall-observed`. Each family sees only its own pipeline rows,
so a hand verdict settles calls of its own origin (an automation-review hand verdict, own or inherited
from the sibling representative, settles like a Test Bot verdict, 7-day match included); the fix,
defect and clearance evidence is shared.

**Settle evidence adapted for automation-review** (SPEC-verify-areview-cost §4.2, D6, T4). On
automation-review rows the evidence steps read: a **fix bounce from either fix origin** (a Grok Fix Bot
bounce, or a qa-wdio-fix-jobs run whose `work/fix_plan.json` diagnoses the failure as product,
`diagnosis.classification: "product"`, a "product hold": the reader sets `facts.bounced` and
`bouncedAt` = the plan's date; task-end dispositions name no product outcome), and **a script fix that
stayed green 14 days** from fix rows of any origin. The **review-page revision** step (and KNOWN by
page revision) is Grok-only: an automation-review row never settles by it. The `areview.*` and
`areviewhand.*` entries list `qa-wdio-fix-jobs` and `areview-fix` (automation-review fix results,
read from the handoff/fix folders) as optional sources in place of `grok-fix-artifacts`; a missing
`areview-fix` receipt is reported as `OPTIONAL_SOURCE_NOT_COLLECTED` like any optional source.

**Clearance** (SPEC-scorecard-areview §2, T20). automation-review writes one `clearance` Outcome per
earlier call it later sees passing (`<primary>/output/automation-review/registry/outcomes.jsonl`). The
`areview` collect source stores each as a `clearance` ledger row keyed by the row id of the call it
names: a Grok call by its ledger row id, an automation-review call by its caseId's row id. Only a
`test-changed-only` clearance observed on or after the call counts; `product-changed-only`, `both`,
`neither` and an unknown attribution never settle and never suspend. It settles a POSSIBLE PROD call as
a false prod call (`review.prod-precision`, `areview.prod-precision`) and a SCRIPT call as correct
(`areview.script-precision`). On an IMAGE or ENV call it settles nothing and **suspends** the call
(owner, 2026-11-19): a suspended call is out of k, n and pending, shown as its own `suspended` count
next to pending, until a conclusive hand verdict or your answer settles it as usual. Nothing is stored
for the suspension; it is derived from the event and the call's class. `--trace` lists the clearance on
each unit it settled or suspended: the `outcomes.jsonl` line, attribution, commit range
(`failCommit..passCommit`), product versions and runs. Only `areview.image-precision` shows a
`suspended` count; no metric scores ENV calls yet.

| id | Question | Unit | Population (n) | Hit (k) | Pending while | Sources |
|---|---|---|---|---|---|---|
| `areview.script-precision` | When it says SCRIPT, is it script? | SCRIPT first call (automation-review) | settled SCRIPT calls, by, in order: your answer (`not-real` = the call was right), the call's own hand verdict, a conclusive hand verdict on the same TC within 7 days, a known product issue or later product evidence (a miss), a script fix of the TC started on or after the call that stayed green 14 days, a `test-changed-only` clearance | fix green 14 days, `test-changed-only` clearance, or a hand verdict that is not product (`FAIL SCRIPT`, `PASS`); a miss is any later product evidence | none of those yet | automation-review runs, hand results, outcomes; fix runs and Jira optional |
| `areview.image-precision` | When it says IMAGE, is it only a baseline change? | IMAGE first call (automation-review) | settled IMAGE calls, by, in order: your answer, the call's own hand verdict, a conclusive hand verdict on the same TC within 7 days, then (unless suspended) a known product issue or later product evidence (a miss), then "baseline updated and green" (a hit: the clearance that saw the TC pass carries `value.baseline.updated: true`, every Spectre shot's baseline set at or after the failure; SPEC-outcomes "Baseline updated") | your answer that it was right (the "Was this IMAGE failure only a baseline change?" card in Needs your input, asked as soon as a call is pending; a note changes nothing), baseline updated and green, or a hand `PASS`. IMAGE reads the raw Test Bot verdict, not the shared normalizer (owner, Checkpoint E 2026-11-19): `PASS` = hit, `FAIL SCRIPT` and `FAIL PRODUCT` = miss (a script failure means the call was not only a baseline change); a miss is also later product evidence | none of those yet; a suspended call is counted apart | automation-review runs, hand results, outcomes; fix runs and Jira optional |
| `areview.fallback` | How often did the pipeline give up? Lower is better (Grok `fallback` adapted, SPEC-verify-areview-cost §4.2, D6) | failed TC (automation-review) | failed TCs in the run summary; MultiJob parents (rule `R-NA-MULTIJOB`) and IMAGE first calls are left out (SPEC-areview-metric-fixes asks 1-2) | first call NOT ASSESSED, or the call's own hand check (the executor's verdict, `facts.executorHand` when a person recorded the settling one) ended BLOCKED, INCONCLUSIVE or ENV HOLD | — | automation-review runs (summary), hand results |
| `areview.field-completeness` | Are possible-prod cards complete enough to reproduce? | POSSIBLE PROD first call (automation-review) | every POSSIBLE PROD first call | every STR field of its case resolved (`facts.fieldsComplete`), or the call's own (not inherited) hand check reached a conclusive verdict (SPEC-areview-metric-fixes ask 4) | the case file was quarantined and no conclusive hand verdict (fields unknown, never a miss) | automation-review runs (summary and cases) |
| `areview.rule-share` | How much is decided without the LLM? (efficiency, not accuracy) | assessed TC (automation-review) | first calls other than NOT ASSESSED | `decidedBy` family `rule` | — | automation-review runs (summary) |
| `areview.on-schedule` | **Removed 2026-11-22** with the Schedule panel (owner, SPEC-verify-areview-cost D4). | — | — | — | — | — |
| `areviewhand.blocked-by-scope` | How often does the scope guard stop a check? Lower is better | hand check (automation-review) | TCs with an executor hand verdict (as `areviewhand.conclusive`, inherited sibling verdicts included) | verdict `INCONCLUSIVE (scope violation)` (the scope audit voided an action outside the script's Actions list) or `BLOCKED (owner stop)` (the agent was told the spec action list is UNRESOLVED and stopped) | — | automation-review hand results |

**Person-recorded hand verdicts** (T21). `run.sh outcome add … --event hand-verdict` appends a
hand-verdict Outcome with `source.kind: 'person'`. The `areview` source reads it into the row it
names (or, with `settles: null`, the TC's latest call reviewed on or before the verdict date, as
automation-review's open calls attach it). It settles the call for `areview.*` like a hand file does:
the call's own verdict beats an inherited one, then the later `when`, and on the same day the person's
verdict wins. The `hand-check` events hand-resume writes are the executor's verdicts: one becomes an
executor hand fact only for a call no final `hand/<slug>.json` covers (own or as an inherited sibling),
so a hand file and its duplicate event count once, while results that never get a hand file
(`BLOCKED (unresolved account / openUrl)`, `INCONCLUSIVE (no output)`, invalid output) still count as
hand checks. Among events on one call, the call's own beats an inherited one, then the later `when`.
`areviewhand.*` score the executor's own verdict (its hand file, `facts.executorHand`), never a
person-recorded one: a call checked only by a person is not a hand check there.


### Defects (all workflows)

| id | Question | Unit | Population (n) | Hit (k) | Pending while | Sources |
|---|---|---|---|---|---|---|
| `defect.precision` | When AI claims a defect, is it real? | Jira defect labelled `ai-discovered` **or** `ai-filed` (counted once if both) | those defects created ≥ cutoff whose **genuineness** is settled (§6), including archived ones | genuine = `real` (§6) | unresolved, or resolved but `unconfirmed` and not yet answered in the review queue | Jira, GitHub, verify labels, corrections |
| `defect.count` | How many defects did AI claim? *(count)* | Jira defect labelled `ai-discovered` or `ai-filed`, created ≥ cutoff | — | all, taken directly from the labels and split by label and workflow (pipeline / qa-test-run / other, via TC or run join) | — | Jira |
| `defect.discovery-coverage` | Of the defects on your features, how many did AI discover? | defect on a feature where you are QA Owner, created ≥ cutoff | all such defects except resolution Duplicate (owner 2026-11-15) | labelled `ai-discovered` or `ai-filed`; a defect without either label counts as human-filed and is listed as **missing coverage** (owner 2026-11-15) | — | Jira (QA Owner `cf[10520]`, feature links) |

### Fix (both origins; SPEC-verify-areview-cost §4.3, D7, D8, 2026-11-22)

One unit = one fix episode of one TC, from either origin (`facts.origin`): `direct` (a
`qa-wdio-fix-jobs` run under `output/qa-wdio-fix-jobs/`) or `areview` (an automation-review fix folder
`handoff/fix/<slug>/`). The ids `fix.*` are reused for both; `fixdirect.*` and
`turnaround.fix-merge:fixdirect` are retired (D8). Every fix id breaks down by `origin`; the retired Grok
Fix Bot's rows are never read. **automation-review endings** (`facts.disposition`): `draft-pr` follows its
PR like any fix (merged and green 14 days = success; an unmerged draft with no activity, the episode,
an attempt or the PR opening, for 14 days is **abandoned**); `failed` with no PR is abandoned at once (a
miss); `proposal-only` is **left out** of `fix.success` (D7), counted apart as `proposalOnly`, and asks
the owner "Why was this fix only a proposal?" in Needs your input (free text: the reason of a
`facts.proposalReasonGiven` correction in `corrections.jsonl`, shown on the episode and beside the
"proposal only" count).

| id | Question | Unit | Population (n) | Hit (k) | Pending while | Sources |
|---|---|---|---|---|---|---|
| `fix.success` | Did handed failures end up fixed? | fix episode (both origins) | episodes handed, less bounced (product) and proposal-only ones | green in the next 3 daily runs after merge, no re-fail and **no repeat fix of the same TC** within 14 days (a repeat fix = the earlier one failed, owner 2026-11-14) | merged < 14 days ago, or still in progress (no PR, activity within 14 days). No PR and no activity for 14 days = **abandoned**, a failure (owner 2026-11-15) | GitHub; `qa-wdio-fix-jobs` and `areview-fix` optional (one missing = partial); later summary JSON |
| `fix.precision` | When a fix merged, did it hold? | merged fix | merged fixes past 14 days | stayed green | < 14 days | same |
| `fix.false-fix` | 1 − `fix.precision`, shown as a guardrail | same | same | re-failed within 14 days | same | same |
| `fix.unauthorized` | Did fixes make unapproved risky changes? | fix PR | fix PRs | ≥1 risky change (assertion removed or loosened, baseline changed, test skipped, timeout/retry/sleep added, any edit outside `tests/` (flag `product_code_touched`; it covers docs such as `AGENTS.md` too, matching the owner rule that such edits need approval)) not listed in that run's approved assertion table | — | GitHub diff, run approval files |

### Skill calls

| id | Question | Unit | Population (n) | Hit (k) | Pending while | Sources |
|---|---|---|---|---|---|---|
| `plan.approved` | Do plans get to approval? | plan run | plans started | reached the approved stage | run still active | qa-test-plan runs |
| `plan.coverage` | Of the expected scenarios, how many did AI generate, miss, or add as noise? | scenario | **expected** = cases in the approved plan; **claimed** = cases in the frozen AI draft. Matched by case id, then by title; unmatched pairs go to the review queue. Draft cases are read from headings or bullets, else from `draft.frozen.json` ids; an empty frozen draft is quarantined `FROZEN_DRAFT_EMPTY`. qa-test-plan never reuses a TC id (owner 2026-11-17, SPEC-nft-authentic §4.1–4.3) | **generated** = in the draft and kept or edited; **missing** = in the approved plan but not in the frozen draft (added in review or a later revision, by a person or the AI); **noise** = in the draft and deleted. Precision = generated ÷ (generated + noise); recall = generated ÷ (generated + missing) | plan not approved yet | frozen AI draft + approved plan (§7: qa-test-plan must freeze the raw draft) |
| `run.detection` | Of the defects the run could catch, how many did it catch? (SPEC-nft-authentic §4.4, owner 2026-11-17) | finding (reported), or (feature, defect) for recall | **reported** = every product issue the run reported (`findings/issues/I-xx.md`: confirmed, suspected or intermittent; blockers and excluded items are not findings; a filing-table `DC-n` row that links no issue file is its own finding, SPEC-data-accuracy §4.1); a finding's verdict is your answer, else the run's own, else the genuineness of the Jira defect it names (key from the issue file's `Jira:` line, the filing table, or a match you confirmed). **expected** = one unit per (feature, defect) in the escape population of a feature `qa-test-run` tested: `ai-found` real defects plus confirmed escapes missed at `run` or `misclassified` (escapes missed at plan, filing or out of reach are not the run's misses) | **found** = `ai-found` and real; **missed** = confirmed escape at `run`; **misclassified** = confirmed escape at `misclassified`. Precision = confirmed findings ÷ findings with a verdict; observed recall = found ÷ (found + missed + misclassified) | finding without a verdict (a finished or paused run's issue nobody filed, suspected or intermittent with no key or left to the owner, is asked "Is it real?" at once, owner 2026-11-20; a confirmed one with no Jira key becomes a match question after 7 days); `ai-found` defect, or confirmed escape, whose genuineness is unconfirmed. A confirmed escape that is archived or Won't Fix is left out (SPEC-data-accuracy §4.2). Unanswered escape candidates are outside until answered. No 30-day timer | qa-test-run results, Jira, corrections |
| `author.merged` | Do authored PRs land? | PR | feature automation PRs: the PR an author run recorded or joined (spec files, then key / TC id / branch), plus the first PR naming a new-feature key that no run claimed ("no qa-wdio-author run found"); a run that opened no PR is left out as superseded or no PR opened (owner 2026-11-18) | merged | open | GitHub, qa-wdio-author runs |
| `author.first-ci-green` | Do they pass CI first time? | PR | merged authoring PRs | first CI run green: the checks on the PR's oldest commit that has any (CI runs on each push's head; 2026-11-16, was the final commit) | first run still pending | GitHub checks |
| `author.contract-coverage` | Did authoring cover the contract? | contract TC | TCs in the approved automation contract (once per TC, latest run) | a merged PR of its feature changed the TC's `spec_path` (owner 2026-11-18) | — | qa-wdio-author run, GitHub PR files |
| `explore.candidates` | How many confirmed candidates did qa-test-explore turn up? *(count)* (X7b) | CONFIRMED (auto-reduced) replay | — | count of `context.candidates` over the `explore_run` records in scope (one unit per candidate); no record in scope → `unavailable` `NO_TASK_METRICS`, never 0 | — | taskmetrics (`qa-test-explore` `explore_run`) |
| `explore.replay-rate` | Of the replays an explore run gated, how many confirmed? Higher is better (X7b) | replay | Σ `context.replays` | Σ `context.candidates` (CONFIRMED auto-reduced), with the Wilson interval | no replay gated → `unavailable` `NOTHING_TO_MEASURE` | taskmetrics |
| `explore.bombadil-only` | How many findings did only Bombadil find? *(total)* Higher is better (X7b) | finding | the triaged `explore_run` records (`context.bombadil_only` not null) | Σ `context.bombadil_only`: triaged real by the owner and not among the scripted run's candidates (`scripted: new`); an untriaged run lowers coverage (`TRIAGE_COVERAGE:k/n`, partial); none triaged → `unavailable` `NOT_TRIAGED`, never 0 | triage not done | taskmetrics |
| `explore.live-minutes` | How long were the explore invocations live? *(total)* Lower is better (X7b) | explore run | `explore_run` records in scope | Σ `context.live_minutes` (invocation live minutes: setup, Bombadil runs, replays, postflight) | — | taskmetrics |
| `verify.decided` | Could the verifier reach a verdict? | verification | every verify label in the AI's scope (pass, fail, block; `not-testable` is out of scope and left out, SPEC defect-verify-verdicts V1.5) | pass or fail (a verdict) | — | Jira |
| `verify.precision` | Do AI passes hold? | `ai-verify-pass` defect | passes ≥ 30 days old | not reopened within 30 days; a reopen is a miss whatever the status, checked first; a miss when the owner moved it to a non-Done status other than a validation status (`owner-rejected`, V1.5) | < 30 days, or still Ready For Validation / Validation In Progress (`awaiting-owner`: auto-close off, the owner has not closed it, V1.5) | Jira (status history, stored status / status category) |
| `verify.coverage` | Did AI verify what needed verifying? | eligible defect | defects needing verification (§5 eligible-set rule: resolved Done on a roster QA owner's defect or feature) | carries a verify label (`ai-verify-not-testable` counts, V1.5) | — | Jira |
| `escape.recall` | Of the defects on features `qa-test-run` tested, how many did the AI find before people did? (Stage 3) | defect on a qa-test-run feature (`facts.escapeState`, SPEC-stage-3 §1) | `ai-found` (claim label, Regression = new feature) whose genuineness is `real`, plus `confirmed` escapes (`ai-missed`, or confirmed in the review queue); rejected candidates, `not-real` AI defects and confirmed escapes that are archived or Won't Fix (SPEC-data-accuracy §4.2) are outside n; an AI claim label found later beats an earlier "rejected" answer (SPEC-nft-authentic §4.6) | `ai-found` | AI defect genuineness not settled; candidate not answered | Jira, qa-test-run runs, corrections |
| `escape.by-step` | Where did confirmed escapes slip through? *(count)* | confirmed escape | — | count per *missed at*: plan, run, misclassified, filing, out of reach, not given; weekly by created day | — | corrections |
| `escape.by-code` | Which kinds of miss repeat? *(count)* | confirmed escape | — | count per code of the signed `escape-codebook.md`, plus *code retired* and *not coded* | no signed codebook → `unavailable` (`NO_CODEBOOK`) | corrections, codebook |
| `escape.rate` | Customer escapes: how many defects escaped to customers? (shown as "Customer escapes") | defect | defects on features that went through qa-test-plan or qa-test-run: parented by or linked to such a feature (owner 2026-11-19; was every defect read). The units panel shows the same population as a Jira filter | customer escape (`ai-escaped` or Affected Customers set) | — | Jira, plan/run joins |

### Cost per success (Stage 2, [SPEC-stage-2-receipts.md](SPEC-stage-2-receipts.md) §5)

**Source since 2026-11-27 ([SPEC-records-only](../2026-11-26-pipeline-scope/SPEC-records-only.md)).** Every
cost and time number reads `task-metric` rows only. All nine cost keys read records (`TASK_SOURCES` in
`metrics/taskCost.mjs`; see "Task metrics and automation-review cost"). The `usage` source reads only the
session stamps. They feed the evidence panels and run attribution, and the source writes no row. The stored
`session-usage` and `run-cost` rows were retired once, as one family, and feed no number. The session rules
below (eligible sessions, run-cost splits, reported active time) describe how the history was measured before
the switch; the backfill turned that history into records. `lib/tests/noSessionLogInScorecard.test.mjs` fails
if scorecard code names a session-log path or imports a transcript reader.

**Ids.** One id per metric and skill: `<metric>:<skill>`, for example `cost.per-success:fixdirect`.
The skill key is the prefix of the skill's success metric (the two fix keys share `fix.success`, each over its origin's rows), and the cost metric reuses that metric's
own hit / miss / pending for each unit (success is never worked out a second time):

| Skill key | Skill | Success metric (its hits are the successes) |
|---|---|---|
| `fix` | Grok Fix Bot *(removed 2026-11-22, replaced by `fixareview` / `fixdirect` on the Automation fix tab (SPEC-verify-areview-cost D6))* | `fix.success` |
| `fixareview` | automation-review fix (stamp skill `automation-review-fix`; a `qa-wdio-fix-jobs` stamp in its fix folder is the same run) | `fix.success`, `areview` rows only |
| `fixdirect` | qa-wdio-fix-jobs (direct; stamp skill `qa-wdio-fix-jobs` outside automation-review fix folders) | `fix.success`, `direct` rows only (was `fixdirect.success`, retired D8) |
| `plan` | qa-test-plan | `plan.approved` |
| `author` | qa-wdio-author | `author.merged` |
| `run` | qa-test-run | `run.detection.precision` (a confirmed finding: verdict real or duplicate) |
| `review` | Grok Review Bot *(removed 2026-11-22, replaced by `areview` (SPEC-verify-areview-cost D6))* | `review.coverage` (TCs triaged) |
| `hand` | Grok Test Bot *(removed 2026-11-22, replaced by `areviewhand` (SPEC-verify-areview-cost D6))* | `hand.conclusive` |
| `areview` | automation-review (stamp skill `automation-review`) | `areview.coverage` |
| `areviewhand` | automation-review hand check (stamp skill `automation-review-hand`) | `areviewhand.conclusive` |

qa-test-explore has no skill key (X7b): no `cost.*:explore` ids. Its `explore_run` task-metric cost adds to
`cost.total:new-feature-test` / `time.active-total:new-feature-test` (section "Task metrics and automation-review cost")
and shows as the Explore USD column of Cost by feature → round.

**automation-review sessions** (SPEC-scorecard-areview §4, T21). **Superseded 2026-11-26 (SPEC-pipeline-scope D6):
automation-review and defect-verify are adopted skills; their cost and time come from task metrics (section
"Task metrics and automation-review cost" below), and the usage reader no longer prices their stamps. The
rules in this paragraph and for those skills' sessions below describe the stored history only.** The skill stamps
`output/automation-review/<profile>/<run>/receipts/session-*.json`: skill `automation-review` from `run`
to `handed-off`, `automation-review-hand` for the hand stage. The usage reader walks that folder too
(both skill names are valid there), and the cost comes from the stamped session's own log as for every
Claude Code skill (the parent `cost-state`; there are no separate subagent token stamps). A review
session pays for every summary call of its run (`facts.runId`); a hand session pays for the rows its
run's hand check decided (`facts.executorHand.runId`, sibling calls of earlier runs included); a
person-recorded verdict has no session. A session that stamped both stages spans two skills and is
`shared-cross-skill` (never spend for either, listed in the notes), as the Stage 2 rules say.

**`RECEIPTS_SINCE` = 2026-11-16**, the day the session stamps shipped
(`scripts/lib/metrics/costSkills.mjs`). A success-metric unit dated before it is counted as
**before receipts** and shown, never put in n. There is no backfill. Pending units are left out of the
spend, the successes and the coverage.

**Sessions, not rows.** Spend is counted once per session (`session-usage` row), however many run rows
it paid for. For a skill, a session is **eligible** when:

1. its §4.3 class is `single` or `shared-skill` (a `shared-cross-skill` session is never spend for any
   skill; its count and USD are listed in the result notes for Data coverage);
2. it stamped at least one unit of the skill's success metric (other rows it stamped, such as plan
   scenarios or bounced fixes, are ignored), and its stamped runs belong to this skill (a Review Bot
   day and a Test Bot day can touch the same pipeline rows; each is spend only for its own bot);
3. every such unit is settled, dated on or after `RECEIPTS_SINCE`, and inside the current filter. A
   session with any pending unit is left out together with all its units, so unsettled work never moves
   the number.

**Spend on a run with no success unit counts** (spec §5.3). A session whose stamped runs belong to this
skill but that matched no unit of the success metric (a qa-test-run run with no findings, a fix-jobs
run whose rows are all bounced or belong to a Fix Bot episode) is eligible spend with 0 successes when
it is not cross-skill, its own row (date = earliest stamp start) is on or after `RECEIPTS_SINCE` and
inside the filter, and none of its runs is stamped by a session of this skill that has a pending unit.
A session that names no run skill never counts this way.

**Per-skill view.** All of this looks only at the sessions of this skill on a row (rule 2): a Review Bot
and a Test Bot session on the same `pipeline-tc` row, or a Fix Bot and a local qa-wdio-fix-jobs session
on the same `fix:grok` row, never affect each other's spend, completeness or coverage. A session that
stamped this skill and another one is still on the row for this skill, so the row is not covered.
Settle's `facts.usage` on a run row stays the summary over **all** its sessions; the cost metrics don't
read it.

An eligible session counts toward USD when it has a reported cost **and** every run row it paid for is
covered (it has at least one session of this skill, and each of them is reported and not cross-skill).
It counts toward tokens when its tokens are known (status `reported` or `tokens-only`; tokens = input +
output + cache read + cache creation, and any null category makes them unknown) and every run row it
paid for has known tokens in all of this skill's sessions. This is spec §5.1's "covered runs": a run
half paid by an unreported session would make the cost look cheaper than it was.

**Runs** in the ratios are distinct stamped runs, one per (skill, run folder) among the counted
sessions' `facts.runs` (a session that names no run counts as one run), not run rows: one plan folder
with many scenarios, or one Review Bot day with many TCs, is one run.

| id | Question | Population | Value | State |
|---|---|---|---|---|
| `cost.coverage:<skill>` | How many runs have a fully reported cost? | settled units on or after `RECEIPTS_SINCE` | units with ≥1 session of this skill, all reported and none cross-skill, ÷ n, with a Wilson CI (a k/n rate) | as any rate (§1) |
| `cost.per-success:<skill>` | What does one success cost? | eligible sessions counted toward USD | Σ reported USD ÷ success hits among their run rows | see below |
| `cost.per-run:<skill>` | Average spend per run | same | Σ reported USD ÷ their distinct stamped runs | see below |
| `tokens.per-success:<skill>` | Same, in tokens (Codex runs count here too) | eligible sessions counted toward tokens (history; since 2026-11-27 the records' step tokens, "AI time, tokens and wall time from records" in §3 Task metrics) | Σ tokens ÷ success hits among their run rows | see below |

The three ratios are **ratios of sums**: no Wilson CI (`kind: ratio`). The result carries
`value`, `spendUsd` or `tokens`, `successes`, `runs` (distinct stamped runs), `unitCount` (their run
rows), `sessions`, `settled` (the coverage n) and
`coverage`, plus `notes` (`beforeReceipts`, `pendingRuns`, `sessionsLeftOut`, `sharedCrossSkill`).
States: `error` when a required source (the success metric's sources or `usage`) was not collected;
`unavailable` when no session counts (`NO_ELIGIBLE_SESSIONS`) or, for the two per-success ratios, the
counted runs have no success (`NO_COVERED_SUCCESS`): never 0 and never a division by zero. Cost per run
still has a value when no run succeeded, because spend on failed runs is the point of it. `partial` when
`cost.coverage` < 100% (reason `COST_COVERAGE:k/n`, coverage carried in `coverage`); otherwise `ok`.
Tokens are never priced and never added to USD.

**Model comparison (§5.2).** `breakdown(<id>, { dim: 'model' })` splits any success rate or cost
metric by the run rows' `model` (filled from usage, §4.5). `mixed` and a missing model (`—`) are their
own groups. A group with fewer than 5 settled runs (n for a rate, `settled` for a ratio) carries
`tooFew: true` and is still shown. A session whose runs fall in different model groups is in neither
group (rule 3).

**Trace.** `status --metric <id> --trace` lists the counted run rows (hits and misses) and, for the
ratios, `sessions`: each session's id, status, USD, tokens, §4.3 class, the run rows it paid for and its
source (the usage cache file).

### By function (V3, [SPEC-by-function.md](SPEC-by-function.md), owner-approved 2026-11-16)

**Owner rules of 2026-11-17 (SPEC-by-function §8).** A defect's `workflow` comes from the pipeline
TC join, the run join or the TC named in the ticket, else the Jira Regression field (Yes =
`pipeline`, Found by new feature testing = `qa-test-run`); `workflowBasis` says which. The
`verify` skill key's stamp skill is `defect-verify` (legacy `rtt-verify` stamps are read as `defect-verify`; a bot `evidence.json` there is not read, 2026-11-18). The
headline counts on the cards and tabs are plain volumes, not catalog metrics: pipeline runs
reviewed, AI regression defects, hand repros, automation PRs; verified pass / block; features with
an approved plan, features tested, AI new-feature defects.

**Functions.** The page groups metrics by what the AI does for QA. Function ids and their skill keys:

| Function id | Name | Skill keys (stamp skill) | Metrics shown |
|---|---|---|---|
| `automation-review` | Automation review | `areview`, `areviewhand` (2026-11-22: `review`, `hand`, `fix`, `fixdirect` left the tab, SPEC-verify-areview-cost D3, D6) | `areview.*`, `areviewhand.*`, `turnaround.hand-verdict:areview`, `duration.per-run:areview`, `defect.precision` / `defect.count` with `workflow = pipeline`; counts: pipelines reviewed, regression defects, hand repros (automation-review rows) |
| `automation-fix` | Automation fix | `fixareview`, `fixdirect` (SPEC-verify-areview-cost §4.3, D3) | `fix.success`, `fix.precision`, `fix.false-fix`, `fix.unauthorized`, `turnaround.fix-merge`; counts: fixes attempted, draft / PRs opened, merged, proposal only (with the owner's reasons), by origin; the fix episode list; Cost by step over both fix skills |
| `defect-verify` (old id `rtt-verify`) | Defect verify | `verify` (`defect-verify`) | `verify.precision`, `verify.coverage` (tiles; `verify.fallback` and `verify.not-testable` (2026-11-30) stay computed and in the API but are not tiles on the tab or its Overview headline, SPEC defect-verify-auto-mode B1) |
| `new-feature-test` | New feature test | `plan`, `run`, `author` (plus the `qa-test-explore` `explore_run` task metrics in its totals, X7b) | `plan.*`, `run.detection.*`, `defect.discovery-coverage` (`defect.precision` with `workflow = qa-test-run` removed 2026-11-20: it repeated *Reported findings confirmed real*, owner), `author.*`, `escape.rate`, `escape.recall`, `escape.by-step`, `escape.by-code`, `explore.candidates`, `explore.bombadil-only`, `explore.replay-rate`, `explore.live-minutes` (section Exploration); Cost by feature → round with Plan / Run / Explore USD |

**Defect verify tab** (SPEC defect-verify-auto-mode B, C; 2026-11-27). Tiles: `verify.precision`, `verify.coverage`
(with its scope line). Under them, **Coverage by QA owner**: the `verify.coverage` population (eligible verify rows in
the filter) grouped by `facts.qaOwner` (`{ accountId, displayName }` only: the defect's own QA Owner, else its owned
feature's), with eligible, verified, coverage and the defect keys, sortable and filterable; "no QA owner recorded"
(a row stored before owners were kept, or no owner anywhere) last. Cost · time · model: a compact totals strip; the
Spend names its **tickets** (distinct Jira keys of the defect-verify runs in the span); model chips add the thinking
effort the record steps name (`model · effort`, the record's `context.effort` when a step names none; the model alone
when neither); **Tickets behind this (n)** holds Cost by defect → run → stage. A stage with no recorded `phase` (records
written before phases) takes it from its step name (defect-verify `PHASES`); `(between steps)` and unknown names stay
unphased. Cost by step: each step row names its models and efforts and expands into one row per ticket (key, runs,
tokens, USD, AI time, wall, model · effort; "not recorded" with neither); no Runs table on this tab. Order: intro and
tiles, Cost · time · model, Cost by step, AI-verified defects.
**Verdict vocabulary on the tab** (SPEC defect-verify-verdicts V1.1-V1.3, 2026-11-30). In the Cost by defect table,
Latest verdict is a chip with words: Fixed (ok), Not fixed (fail), Blocked (block), Not AI-testable (muted), Skipped ·
fix not in env (pending), No env · not configured (pending; V5 `NO_ENV`). Jira settle is a chip too: Awaiting owner, Owner rejected, Held 30 days, Holding · 30-day
window open, Reopened within 30 days, Still reproduces, Fell back to a person, Not AI-testable. The old *Next action*
column is now **Build inclusion** (the latest run's inclusion `nextAction`). A new **Next step** column holds
`defectVerify.nextStep`: owner to close (awaiting-owner); re-verify on next fix (NOT_FIXED, or a FIXED the owner
rejected or that reopened); unblock: <reason> (BLOCKED, the latest run's `context.blocked_reason`, from `results.json`
`blocked.reason` cut to 80 characters; plain "unblock" without one); re-check when <env> upgrades (SKIPPED, the record's `context.env`,
else "the env"); configure the env slot (NO_ENV, with `: <slots>` from `context.no_env_slots` when recorded); none (a FIXED that holds or is in its window, NOT_TESTABLE, pilot). A **verdict mix** strip above the
table counts the defects by latest verdict (`defectVerify.verdictMix`, with Awaiting owner on its own and Other only
when a pilot verdict is present). A legend under the table gives each verdict in one line: BLOCKED = attempted but
could not run; SKIPPED = not attempted, the fix is not in the env yet; NO_ENV = not attempted, no env with the
ticket's repro host is configured (`QA_ENV_<SLOT>` keys) and the fallback is off, no Jira write (its own mix count). The AI-verified defects list names the new
outcomes (Awaiting owner, Owner rejected, Not AI-testable) and the result *AI verify not testable*.

**New skill key `verify`** (stamp skill `rtt-verify` since 2026-11-17; success metric `verify.decided`). It gets the six
per-skill columns below like every skill key.

| id | Question | Population | Value | State |
|---|---|---|---|---|
| `verify.fallback` | How often did the AI verifier fall back to a human? | every verify label in the AI's scope (pass, fail, block; `not-testable` left out, V1.5) | block ÷ (pass + fail + block) = 1 − `verify.decided` (a k/n rate, Wilson CI) | as any rate; lower is better |
| `verify.not-testable` | How often is a verified defect out of the AI's reach? (SPEC defect-verify-verdicts V1.5, 2026-11-30) | every verify label (pass, fail, block, not-testable) | not-testable ÷ every verify label (a k/n rate, Wilson CI); the units panel lists the not-testable ones only | as any rate; lower is better |
| `time.active-per-success:<skill>` | AI active time per success | the key's records (as `cost.per-success`; 2026-11-27, before that eligible sessions) | Σ known step AI ms (`steps[].ai_seconds`, see "AI time, tokens and wall time from records" below) ÷ every success hit in the filter; `activeMs` = the AI sum, `wallMs` = Σ elapsed ms (wall time) | as the cost ratios, with `TIME_COVERAGE:k/n` (partial) instead of the cost reason; `TIME_NOT_REPORTED` (unavailable, never 0) when no record has step AI time; the result still carries `wallMs` |
| `time.active-per-run:<skill>` | AI active time per run | same | Σ known step AI ms ÷ the records' distinct `run_id`s; `wallMs` as above | same |
| `cost.total:<function>` | What did this function cost? | the `task-metric` rows of the function's skills, in the filter (`FUNCTION_TASK_SOURCES`, `metrics/taskCost.mjs`; 2026-11-27, before that `session-usage` rows) | Σ `llm_cost_usd` of the paying attempts (`kind: total`) | `unavailable` `NO_TASK_METRICS` when none; `partial` `COST_COVERAGE:k/n` when some records have cost `unavailable`; `unavailable` `NO_SKILL_KEYS` for Formal verification, which has no skill keys and so no records of its own |
| `time.active-total:<function>` | How much time did it take? | same records | Σ known step AI time (`steps[].ai_seconds`) of the records, in ms (`kind: total`; 2026-11-27, T43B). `wallMs` = Σ `elapsed_seconds` of the paying attempts (the records' wall time, waiting included), shown as "Wall time" beside it; `k` = records with step AI time | `partial` `TIME_COVERAGE:k/n` when some records have no step AI time (they add nothing, never 0); `unavailable` `TIME_NOT_REPORTED` (with `wallMs`) when none has; `NO_TASK_METRICS` / `NO_SKILL_KEYS` as `cost.total` |
| `turnaround.hand-verdict` *(removed 2026-11-22, replaced by `turnaround.hand-verdict:areview` (SPEC-verify-areview-cost D6))* | Review day → hand verdict | failed TCs from a daily summary that got a hand verdict | median days, with p75 and n (`kind: duration`) | `unavailable` `NOTHING_TO_MEASURE` with no unit |
| `turnaround.hand-verdict:areview` | automation-review run created → hand verdict (SPEC-verify-areview-cost §4.2, D6) | automation-review failed TCs from a run summary that got a hand verdict (the settling one, own or inherited) | median days from the run's created instant (run.json history, its calendar day in UTC) to the verdict's `when`, with p75 and n (`kind: duration`) | same; a TC whose run has no recorded created instant, or whose verdict has no date, is left out (`notes.dropped.missingDate`), never estimated |
| `turnaround.fix-merge` (replaces `turnaround.fix-merge:fix` and `:fixdirect`, SPEC-verify-areview-cost D6, D8) | First fix attempt → PR merged | fix episodes of both origins with a merged PR | same | same |
| `turnaround.verify` | Defect resolved → AI verify label | verify-labelled defects with both dates | same | same |
| `turnaround.author-merge` | Author run → PR merged | merged authoring PRs | same | same |
| `duration.per-run:areview` | Wall time per automation-review run, and per phase | completed runs (run.json state `re-rendered`): created → re-rendered from run.json history; per phase the run.json `phases` spans, a phase recorded twice (the re-render) summed within its run | p50 (= value) and p90 in milliseconds, with n (`kind: duration`, unit `ms`); `phases.<name>` = { p50, p90, n }; `pending` = runs not complete yet, never timed (SPEC-scorecard-areview §4, T21) | `unavailable` `NOTHING_TO_MEASURE` with no completed run; a complete run missing an instant is left out (`notes.dropped.missingTime`) |

**Active time** (history, before 2026-11-27; the time metrics now read the records' step `ai_seconds`, and the records' `elapsed_seconds` is the wall time `wallMs`) is reported only: Claude Code `totalAPIDuration + totalToolDuration` from the same
`cost-state` record as the cost; Grok `apiDurationMs` from the usage receipt when present; Codex
reports none. Session wall time is never used (it includes waiting on a person).

**Turnaround** counts only units with both dates recorded (days between two calendar days, no
estimate). Median and p75 are linear-interpolated quantiles over the units; n is always shown, and
fewer than 5 units carries `tooFew: true`. `turnaround.plan-approve` is deferred: plans record no
approval date.

**Dimension `feature`** (the Jira key, owner 2026-11-16), derived per row: `pipeline-tc` and `fix`
→ the key prefix of the TC id (`BCIN-9416_12` → `BCIN-9416`); `plan-scenario`, `author-pr` →
`facts.key`; `run-finding`, `escape` → the key prefix of `facts.feature`; `defect`, `verify` →
each of `facts.featureKeys` (a row with two features is in both groups). A row with none is
"(no feature key)". Legacy `TC12345_nn` ids stay there (no map exists).

**Dimension `pipeline`** (SPEC-pipeline-scope D6; replaces the ReportEditor-or-Afternoon family, which is
removed). The pipeline id of a `pipeline-tc`, `task-metric`, `fix` or `areview-run` row: `facts.pipeline`
when present (task-metric rows: `context.pipeline`, else `product_area`), else the pipeline of the row's
`view`, else (a fix or run row, which has no view) its run's profile when that is a pipeline id, else `—`.
The view map is the five known views (`CustomAppWebTest` → `customapp`, `Grid` → `grid`, `LibraryHome` →
`libraryhome`, `ReportEditor` → `reporteditor`, `SubscriptionWebTest` → `subscription`) plus the
`jenkins-view` sources of `skills/automation-review/profiles/*.json`; a profile never remaps a known view,
so legacy `afternoon` rows land in their pipeline by view. Every other row is `—`. A breakdown by
`pipeline` lists all five known pipelines, empty ones included. The same key is a filter
(`--pipeline <id>`, API `pipeline`).

**Dimension `platform-version`** (SPEC-pipeline-scope D6). The platform (library server) version a row was
reviewed on: `facts.platformVersion`. `task-metric` rows carry the record's `platform_version`;
automation-review `pipeline-tc` rows carry the case file's `server.libraryVersion` (null when that field is
unresolved, shown `—`). It is a dimension (`status --breakdown platform-version`) and a filter
(`status --platform-version <v>`, API filter key `platformVersion`); the filter narrows every metric, cost
included, to rows of that version. The API lists the known versions (`knownPlatformVersions` in
`meta` of `/api/results` and in `/api/filters`): distinct values, sorted numerically part by part,
newest first.

**Dimension `attempt`** (task-metric metrics only): `first` when a record's `attempt` is 1, `retry` when
it is higher (a judge repair or a hand retry happened); `—` on every other row.

**All pipelines, a case counted once.** A case that two pipeline views both reviewed (same job, TC id and
build number) is one case in every overall number (assumption 7): after the filters, `areview` `pipeline-tc`
units with the same job, `facts.tc` and `facts.build` in different pipelines are merged (the first
pipeline keeps its copies), so a pipeline filter or breakdown group keeps its own copy and "All" counts it
once. The same case re-reviewed in one pipeline on another day is not merged, and a row with no build is
never merged.

**Dimensions `layer` and `rule`** (SPEC-scorecard-areview §4, T21): every `areview.*` rate breaks
down by the first call's decision layer, the `decidedBy` family (`rule`, `llm`, `guardrail`, `owner`),
and by its rule id (`facts.rule`: the deciding rule, or the carried-forward rule of an owner call).
A call without one, and every row that is not an automation-review pipeline row, is `—`.
`status --metric areview.prod-precision --breakdown layer` separates rule, LLM and guardrail calls.

**Defect workflow.** A defect is `pipeline` when a pipeline TC's hand verdict names it, or (owner
2026-11-16) when one of the TC ids named in its summary or description (`facts.tcIds`; the text is
never stored) is a pipeline TC; `qa-test-run` when a run finding names it; otherwise `other`. The
existing joins apply first.

### Cost by step and function totals ([SPEC-verify-areview-cost.md](SPEC-verify-areview-cost.md), owner-approved 2026-11-22)

**Run-cost rows.** *(Retired 2026-11-27, SPEC-records-only T41: no `run-cost` row is written or read. Cost by step reads the record `steps`, and the function totals read the records. This section describes the stored history.)* For every session stamped by `defect-verify`, `automation-review`,
`automation-review-hand`, `automation-review-file`, `automation-review-fix` or `qa-wdio-fix-jobs`, the
collect splits the session's usage (main transcript and subagent transcripts, one line per API
response) into one `run-cost` row per stamped run (lane `run-cost`, id
`run-cost:<runtime>:<session>:<runDir>[#stage]`; spec §4.8). Usage goes to the run whose stamp window
holds it; a subagent goes to the run whose folder its first message names; inside a run, to the trace
step whose window holds it, or to the step its agentType names (judge, synth, hand, agent work).
Steps come from `cost_report.json` (defect-verify), else the run's trace (`trace.jsonl`,
automation-review `trace/trace.jsonl`), else the run reads "steps not recorded". Usage two runs'
windows share is "(shared)", counted once; usage outside every run window is "rest of session".
Per session: Σ runs + shared + not recorded + rest = the session total (reconciliation, shown in each
run's Cost panel).

**Reported or priced (D1, D9).** A session total is `reported` (the runtime's own figure: Claude
`cost-state.totalCostUSD`, or a scheduled `claude -p` session's `total_cost_usd` from
`output/automation-review/logs/sessions/`) only when it covers the whole session. A transcript's
`cost-state` covers only its last process: when it starts more than 2 minutes after the first usage
line (a resumed session), or is missing, the session is `priced` over all its usage, for every
function, and the partial figure is kept as `reportedPartialUsd`. A step's USD is priced unless its
run is the whole session. Rates: `lib/run-trace/metrics/rateAuthority.mjs` (as of 2026-11-22), per 1M
tokens — claude-opus-5-5 4 / 20 / cache read 0.20 / cache write 5 min 5, 1 h 8; claude-sonnet-5-5
2 / 10 / 0.10 / 2.5 / 4; claude-haiku-5-5 0.10 / 0.50 / 0.01 / 0.125 / 0.20; claude-fable-5-2
8 / 40 / 0.20 / 10 / 16. Checked against Claude Code's reported costs (exact to the cent on full
sessions). An unpriced model leaves its USD unknown, never 0.

**Function totals.** `cost.total:<function>` and `time.active-total:<function>`: a session with
run-cost rows pays each function the totals of its runs of that function's skills, plus its shared
and not-recorded parts when every run they cover belongs to that function (else they are listed
under `sharedAcross`). Its rest of session is never counted; it is listed as
`notes.outsideRunWindows` and shown under Spend. Sessions without run-cost rows (New feature test
skills) keep the whole-session rule. Spend shows how many sessions are priced and why.

**AI time of a split session** (Fix-E, 2026-11-22). A run's AI time (`aiMs`) comes from its transcripts
(main and subagents, timestamps only): model time runs from the previous record to an assistant line,
tool time from a tool_use to its tool_result; time ending in a human prompt, an AskUserQuestion or
ExitPlanMode answer, or a synthetic line is waiting and left out. Intervals go to runs and steps like
usage. `wallMs` (the window, idle included) is shown as Wall, never as AI time. On 67 single-process
local sessions the transcript time ran at a median 0.97 of the cost-state's API + tool time (p10 0.85,
p90 1.02): reported API time also counts calls that write no line. Resumed sessions report only their
last process (D9), so there the transcript figure is the complete one.

**Per-skill columns for split sessions.** `cost.per-*`, `tokens.per-success` and `time.active-per-*` of a
skill count a session with run-cost rows of that skill as its runs' totals plus the parts wholly its
own (as the function Spend does for a one-skill function), never the rest of the session. Who is in
the population is unchanged.

**Cost keys added 2026-11-22.** `areviewfile` (stamp skill `automation-review-file`, no success metric
yet: per-run ids only, per-success ids `NO_SUCCESS_METRIC`); `fixareview` (`automation-review-fix`, and a
`qa-wdio-fix-jobs` stamp inside an automation-review `handoff/fix/` folder) and `fixdirect`
(`qa-wdio-fix-jobs` elsewhere), both scored by `fix.success` over their own origin. Removed: `fix`,
`review`, `hand` (Grok bots).

**Cost by step on the tabs.** RTT verify: flat steps (read-ticket, build-inclusion, case-list,
approve-cases, browser-confirm (strategy-test), verdict, approve-verdict, comment, apply). Automation
review: stages analyze (gather … handoff with the judge and synth subagents), hand check, file; a
step only the review has counts as analyze whatever stamp window it fell in. Automation fix: flat
steps (agent work, worktree, validate, scan, candidate, local-run, publish, record-pr).

**Unknown cost in Cost by step** (owner decision 4, 2026-11-27, T43B). A step or stage row whose records include
one with unknown cost shows the sum of the known costs, never 0, with `usdCoverage` = { k records with a known cost,
n records in the row }; the tab reads "$X (k of n records reported)", as Spend shows its coverage. The row is
unknown only when no record in it has a cost. A run row (one record) stays unknown when its record has no cost.

### Task metrics and automation-review cost (SPEC-pipeline-scope D3, D4, D6)

**The `taskmetrics` collect source.** `collect --sources taskmetrics` (on by default; also
`read taskmetrics --dry-run`) reads `output/**/metrics/*.json` under the primary checkout (at most six
folders deep, never `metrics/versions/`, never through a symlink), validates each file with
`validateTaskMetrics` (`lib/task-metrics/`, `qa-task-metrics/v1`) and writes one `task-metric` row per
valid file. An invalid or unreadable file is a warning and a quarantine entry on the `taskmetrics`
receipt (reason `INVALID_TASK_METRICS`, status `partial`), never a row. Row id
`task-metric:<skill>:<run_id>:<task_id>`; `date` is the local date (Asia/Shanghai) the run started, the
earliest `attempts[].started_at` that parses, else `recorded_at` (a record rewritten later stays on its run
day; the attempt timestamps themselves never reach the row);
`view` and `job` come from `context`, `model` from `model`. Facts: `skill`, `taskType`, `pipeline`,
`platformVersion`, `roundId`, `attempt`, `attempts` (`n`, `kind`, `outcome`, `model`, `elapsed_seconds`,
`llm_cost_usd`), `costUsd`, `costSource`, `elapsedSeconds`, `humanMinutes`, `agentVerdict`,
`referenceVerdict`, `evaluation`, `tcId`, `build`, `parentBuild`. A metric that requires the source is
`SOURCE_NOT_COLLECTED:taskmetrics` until a collect read it, and `NO_TASK_METRICS` (unavailable, never 0)
when the source was read and holds no record in scope.

**Adopted skills.** Every stamp skill is adopted (2026-11-27, SPEC-records-only T37): automation-review,
defect-verify, qa-test-plan, qa-test-run, qa-wdio-author and qa-wdio-fix-jobs. The usage reader prices no stamp:
it writes no `session-usage` or `run-cost` row, and no transcript or session log is read (T41 deleted those
readers). Sessions stored before the switch stay in the ledger, retired, and pay nothing.

**Cost, cost per success, tokens and time of an adopted function** read `task-metric` rows only; the
success metric and its units are unchanged:

| Cost key / function | Records read | Attempts that pay it | Elapsed (wall) time, `wallMs` |
|---|---|---|---|
| `areview` | `automation-review` `failure_triage` and `review_run` | every attempt whose `kind` does not start with `hand` or `file` | the `review_run` record's own `elapsed_seconds` (wall time to `handed-off`) |
| `areviewhand` | the same records | attempts whose `kind` starts with `hand` (`hand`, `hand-retry`) | the sum of those attempts' `elapsed_seconds` |
| `areviewfile` | the same records | attempts whose `kind` starts with `file` | the sum of those attempts |
| `fixareview` | `automation-review` `script_fix` | every attempt | the sum of the attempts |
| `verify` | `defect-verify` (every task type) | every attempt | the sum of the attempts |
| `plan`, `run`, `author`, `fixdirect` | the skill's own records, every task type (its run type and the backfill's `shared_session`) | every attempt | the sum of the attempts |

Cost is the sum of `llm_cost_usd` of the paying attempts of every record in scope (the filters apply to the
record's own row: pipeline, platform version, dates). A record whose cost is `unavailable` (a Copilot or
Codex run) lowers coverage (`COST_COVERAGE:k/n`, state partial) and adds nothing, never 0. Per-run divides
by distinct `run_id`s; per-success by every hit of the success metric inside the filter (a case counted once in
All), whether or not the record that paid for it has a known cost (owner decision 2, 2026-11-27: the rule verify
and areview already used). A key with no success metric (`areviewfile`) stays `NO_SUCCESS_METRIC` for
per-success and coverage.

**AI time, tokens and wall time from records** (owner decisions 1 and 3, 2026-11-27, T43B). A record's steps carry
`ai_seconds` (model + tool time from the transcript's active intervals, waiting on a person left out:
`lib/run-trace/usage/activeIntervals.mjs`) and `tokens` (input + output + cache read + cache write). Steps name no
attempt, so a record's steps belong to a descriptor's share only when the share pays **every** attempt of the
record (the rule Cost by step already uses). A share of only some attempts (the automation-review hand / file /
review split of one triage record) has unknown AI time and tokens. A whole share's AI time is the sum of its
steps' finite `ai_seconds` (tokens: of their finite `tokens`); a share with no finite value is unknown and adds
nothing, never 0. `time.active-*` = the known AI time with `TIME_COVERAGE:k/n` (partial) and `TIME_NOT_REPORTED`
(unavailable) when no share knows it; `tokens.per-success` = known tokens ÷ every success hit in the filter, with
`TOKEN_COVERAGE:k/n` and `TOKENS_NOT_REPORTED` likewise. Every time result also carries `wallMs`, the sum of the
records' elapsed seconds as the table below says (wall time, waiting included), shown as "Wall time" on the tab and
never as AI time. As of 2026-11-27 only records written with a stage trace carry `ai_seconds` (two plan rounds and
one defect verification); backfilled records with a single `(not recorded)` step have tokens but no AI time, and
automation-review records have no steps.
`cost.total:automation-review` is the sum over every attempt of the review records, `cost.total:rtt-verify`
over `defect-verify`; `cost.total:automation-fix` adds the `script_fix` records to the direct
qa-wdio-fix-jobs records, and `cost.total:new-feature-test` sums the plan, run and author records plus the `qa-test-explore`
`explore_run` records (every attempt; X7b). `time.active-total:*` sum the step AI time above, and their `wallMs` follows the table.
These totals need the `taskmetrics` source only. Formal verification has no skill keys, so its two totals are `unavailable` `NO_SKILL_KEYS`.

**New automation-review metrics** (rows `failure_triage`, source `taskmetrics`; dimensions as every
areview metric plus `attempt`):

| id | Question | Population | Value |
|---|---|---|---|
| `areview.cost-usd` | *Not a separate metric:* the cost of a review is `cost.total:automation-review` (one sum, no second definition). | | |
| `areview.attempts-mean` | How many attempts does a triaged case take? Lower is better | `failure_triage` records in scope, grouped into cases (below) | Σ `facts.attempt` ÷ the number of cases (a rule decision is attempt 1); `runs` is the case count |
| `areview.retry-cost-share` | How much of the triage cost is retries? Lower is better | `failure_triage` records in scope with every attempt cost known | cost of the case attempts numbered `n > 1` ÷ cost of all attempts; unavailable `COST_NOT_REPORTED` when none is known |
| `areview.human-minutes` | How long did people work on the reviews? Lower is better | `failure_triage` and `review_run` records in scope | sum of `human_intervention_minutes` (what a person reported, else 0) |

**Same-day re-runs** (issue #1307). automation-review writes a re-run of the same pipeline and day to a sibling
`-N` folder, run id `<pipeline>:<day>-N` (`reporteditor:2026-11-21-2`). A **case** is one job × TC of a base run
together with the same job × TC in its `-N` re-runs; its attempts are numbered across the records, base run first,
then the re-runs by `N`. So a re-run adds attempts (retries) to a case, never a case: `areview.attempts-mean`
divides by cases and `areview.retry-cost-share` counts every re-run attempt as a retry when the base run triaged
the same job × TC (a job × TC only the re-run triaged is a case of its own, starting at attempt 1). A record with
no TC is its own case. Spend (`cost.total:automation-review` and every `cost.*` / `time.*` total) and the
**Records behind this** table keep every record: the money was spent. The records table marks a re-run's rows
`re-run of <base run>` and decides first / retry across the case the same way. The `attempt` dimension still
splits by the record's own `facts.attempt`. The TC lane (`pipeline-tc`) reads no `-N` folder, so the review
rates are unchanged.

**`areview.tc-fail-frequency`** (kind `view`, not a rate: no k, n or CI). Which TCs fail again and again,
per pipeline. One entry per (pipeline, TC):

- `failedRounds`: distinct `round_id`s among the TC's `failure_triage` task-metric rows (a TC counts once
  per round, whatever the retries); for legacy `pipeline-tc` rows of an automation-review run with no task
  metrics, distinct `facts.runId`s.
- `roundsReviewed` (the denominator): the pipeline's distinct reviewed rounds: `review_run` `round_id`s,
  plus the legacy `runId`s. A round counts whether or not the TC's job failed in it, and the TC's job having
  run is not checked: a failing TC is always in a reviewed round.
- `rate` = `failedRounds` ÷ `roundsReviewed`; `lastFailedAt` (the date), `lastFailedPlatformVersion`,
  `lastClass` (the agent verdict; legacy rows: the triage class) of the latest failed round; `jira` (a Jira
  key an areview row names); `currentStreak`: the pipeline's most recent reviewed rounds, newest first, in
  which the TC failed, up to the first where it did not.
- Sorted by `failedRounds`, then `rate`, then pipeline and TC. The `pipeline`, `platformVersion`, `from`
  and `to` filters narrow the rows first, so the denominator narrows with them.
- `status --metric areview.tc-fail-frequency [--breakdown pipeline] [--limit N]` (default 50, a positive
  integer); API `GET /api/tc-fail-frequency` with the same filters and `limit`, read-only.
  The metric value is `count` (the number of entries); `entries` are attached when a limit is given.

### Formal verification ([SPEC-scorecard-formal-tab.md](../plans/2026-11-24-formal-coverage-scorecard/SPEC-scorecard-formal-tab.md), owner-approved 2026-11-24)

**Source.** The `formal` collector source writes the `formal` lane: one row per record, `facts.kind` one of
`tlc-run` (`output/qa-test-plan/models/**/run.json`, `formal-tlc-run/v1`), `coverage`
(`<plan>/formal/coverage.json`, `formal-coverage/v1`), `result` (one per row of `<plan>/model/coverage.md`'s
`| Result | Kind | Went to |` table), `pbt-run` (`output/qa-formal/pbt/**/summary.json`, `formal-pbt-run/v1`),
`surface` (each `references/models/registry.json` entry), `backlog-item` (each surface's `backlog.md` row) and
`plan` (a model plan and every same-key plan without one: frozen-draft cases, distinct `Qn` ids, alignment rows,
the owner's gate wall time and reported minutes from `trace.jsonl`). Receipts: `formal-tlc`, `formal-plans`,
`formal-pbt`, `formal-base`. A bad file is quarantined with a reason (`JSON_UNPARSEABLE`, `FORMAL_RECORD_INVALID`,
`RESULTS_TABLE_MISSING`, `RESULTS_ROW_INVALID`, `REGISTRY_INVALID`, `BACKLOG_INVALID`, `BACKLOG_MISSING`). Raw
Bombadil traces are never read. A PBT summary's `onsets` is a count (no positions), and its run-level `verdict` is shown beside the run. **No targets** (ADR 0041): the tab shows no pass/fail colour on these numbers.

| id | Question | Unit | Population (n) | Hit (k) | Pending while | Sources |
|---|---|---|---|---|---|---|
| `formal.tla.plans` | How many plans used the behavior model? *(count)* | plan folder | — | plan folders with `model/` or `formal/coverage.json` | — | formal-plans |
| `formal.tla.arrow-coverage` | How much of each model's state graph do the cases cover? | model arrow | the arrows of each plan's latest `coverage.json` (unknown arrows are left out) | covered by a case | — | formal-plans |
| `formal.tla.results-placed` | Did every model result land somewhere in the plan? | Results row | rows of every model plan's Results table | went to a `Qn`, an `Align n` row, a `TC-n` case or a `BG-n` backlog row (`none: <reason>` misses) | — | formal-plans |
| `formal.tla.able-to-fail` | Could each model fail? | model plan | plans with a model | an `able-to-fail` run of the plan broke a feature rule: its `featureRulesBroken` (the broken rules that are not `INVARIANT`s of the surface's base cfg) is not empty, the same definition qa-test-plan's coverage gate uses. A record older than that field falls back to its broken rules minus the base cfg INVARIANTs (the `surface` row's `baseRules`); with no base cfg to read the plan is pending. The runs are the plan's `run.json` records merged with its `runs.jsonl` pointers (`formal-tlc-run-pointer/v1`; `run.json` wins on the same run), so a run in a custom out dir still counts | — | formal-plans, formal-tlc |
| `formal.pbt.runs` | How many PBT explorations ran? *(count)* | PBT run | — | every `summary.json` | — | formal-pbt |
| `formal.pbt.replayed` | Do user-visible leads replay? | PBT run with a user-visible `lead` | runs whose lead was replayed | the replay gate passed: reproduced in at least 2 of 3 attempts (`reproduced × 3 ≥ attempts × 2`) | the lead has no replay yet | formal-pbt |
| `formal.cost.model-share` | What share of a plan run's USD goes to the model steps? | qa-test-plan `plan_round` record with traced `steps` (a backfilled `(not recorded)` record has no split) | traced plan rounds | Σ USD of `model-author`, `model-run`, `coverage` ÷ Σ round USD (a share of sums: shown with both sums, no interval) | a model step or the round total has no USD | taskmetrics |
| `formal.base.backlog-open` | How much does the base still owe? *(count, per surface)* | backlog row | — | status `open`; `bySurface` splits the count | — | formal-base |

### Feature delivery ([SPEC-feature-delivery.md](SPEC-feature-delivery.md) §5, T2 to T6 of 2026-11-24)

**Scope.** Function `feature-delivery` (no skill keys, so no cost, time or model). Every result
covers **one release**: the `delivery-feature` rows whose `facts.release` is the chosen release
(the tab's picker; default the newest tracked release by version order; a removed release is never the
default, and its rows ask no Needs your input card). The page's time span does
not apply. The state comes from that release's receipt `delivery@<release>`: no receipt and no rows =
`error` `SOURCE_NOT_COLLECTED:delivery@<release>`; a `partial` receipt = `partial`. Breakdowns and
filters: `project`, `kind` (`feature` / `er-story`) and `ai-tested` (`yes` / `no`).

**Spans** use the recorded instants of the status history (`transitions`, the first entry to each
status), in days to one decimal in the reasons, never estimated. Done or Validated is the first entry
to either. Median and p75 are the linear-interpolated quantiles of the turnarounds, with n; fewer
than 5 units carries `tooFew: true`. Every unit has a one-line reason, e.g. "In Progress 2026-11-13
→ Done 2026-11-24: 10.8 days".

| id | Question | Population | Value | State |
|---|---|---|---|---|
| `delivery.lead-time` | How long from first In Progress to first Done or Validated? | features of the release | median days (= value), p75 and n (`kind: duration`, unit `d`); a measured feature is a hit with its days | not yet Done or Validated = pending; left out with its reason: no In Progress transition, current status Rejected ("rejected, not delivered"), transitions unreadable (`transitionsReason`), Done before In Progress; `unavailable` `NOTHING_TO_MEASURE` with nothing measured |
| `delivery.stage-time.dev` | Dev: In Progress → Ready For Validation | same | same, per stage | a stage whose end is not reached while the feature is open = pending; a delivered feature that skipped the stage, or a stage without its start, is left out of **that stage only**; rejected and unreadable as above |
| `delivery.stage-time.wait` | Waiting for QA: Ready For Validation → Validation In Progress | same | same | same |
| `delivery.stage-time.validation` | Validation: Validation In Progress → Done or Validated | same | same | same |
| `delivery.loop-backs` | How often did a feature move back from validation? | features of the release with readable transitions | count = moves from Ready For Validation or Validation In Progress back to In Progress or To Do, in total; k = features with at least one, n = features (`kind: count`); the reason lists each move | transitions unreadable = left out; `unavailable` with no readable feature |
| `rework.count` | How many family defects had to be fixed? | `delivery-defect` rows of the release's features after the filters: every defect parented by a family member or linked to the feature or a family member, any Regression value (§13 answer 2); a defect on two features counts **once in the release total** (and in the units), as the unit of its first feature by key, and once in each feature's `byFeature` | count = defects resolved Done, in total (k = n = count, distinct defect keys) and per feature (`byFeature`, 0 included); reason e.g. "BCIN-10864 Done 2026-11-18 · linked" (`kind: count`) | no resolution = pending; any other resolution (Will Not Fix, Duplicate, Cannot Reproduce, …) left out "resolved &lt;resolution&gt;: not rework"; features but no defect = 0; `unavailable` with no feature after the filters |
| `rework.time` | How long did a rework defect take to fix? | the `rework.count` population (each defect key once) | median days (= value), p75 and n (`kind: duration`, unit `d`, lower is better): created → the latest merged PR for the key (`mergedAt`); with no merged PR, created → the Jira `resolutiondate`, and the reason says "no PR found: Jira resolution date"; reason e.g. "BCIN-10864 created 2026-11-17 → react-report-editor#1899 merged 2026-11-18: 0.8 days" | unresolved = pending; other resolutions left out as in `rework.count`; left out: no PR and no resolution date, an end before the defect was created; `unavailable` with nothing measured |
| `rework.by-fixer` | Who fixed the rework? | the `rework.count` population (each defect key once) | count = defects resolved Done (k = n = count); `byClass` = [{ code, label, count }] in § 5.1 order, 0 included, so the page shows shares: MOSS · by hand, MOSS PR closed · by hand, no MOSS PR · both · no PR found (`kind: count`); the reason names the class and the PRs, oldest first, e.g. "MOSS · MOSS react-report-editor#1899 merged" | unresolved = pending; other resolutions left out; a MOSS PR still open beside a person's merged PR counts as the "MOSS PR closed" case (it was not the fix) |
| `moss.wasted` | How many MOSS PRs went to defects that were not fixed? | MOSS PRs (`delivery-pr` rows with `authorClass: moss`, any state, the label not required) of the defects of the release's features after the filters | k / n with the Wilson interval (`kind: rate`, lower is better), count = k: k = the defect resolved anything but Done (Will Not Fix, Duplicate, Cannot Reproduce, …), n = MOSS PRs whose defect is resolved; reason e.g. "MOSS react-report-editor#1927 open · BCIN-10935 resolved Will Not Fix" | the defect unresolved = pending; `unavailable` `NOTHING_TO_MEASURE` with no MOSS PR |
| `moss.close-reason` | Why were MOSS's PRs closed? | closed (unmerged) MOSS PRs (`delivery-pr` rows with `authorClass: moss`, `state: closed`) of the defects of the release's features after the filters | count = PRs with a reason (k = n = count); `byCode` = [{ code, label, count }] in § 5.2 order, 0 included: wrong fix · incomplete · replaced · defect not valid · other (`kind: count`). First match wins: (1) the defect resolved anything but Done → defect not valid; (2) a person's PR for the key merged after the MOSS PR closed → replaced, naming that PR; otherwise another MOSS PR for the same key (a different repo#number) that merged, before or after the close → replaced, "replaced by MOSS's own &lt;repo&gt;#&lt;n&gt; merged &lt;minute&gt;" (owner, 2026-11-24); the person's PR is named when both exist; (3) the owner's answer, `facts.mossCloseReason` in `corrections.jsonl` (one of the five codes, with free text; marked corrected); rules 1 and 2 always come first. Reason e.g. "MOSS workstation-homescreen-admin#939 closed 2026-11-18 01:20 UTC · replaced by kawang_mstr productstrings#17539 merged 2026-11-18 01:35 UTC", "MOSS workstation-homescreen-admin#944 closed 2026-11-21 10:00 UTC · replaced by MOSS's own productstrings#17589 merged 2026-11-21 19:30 UTC" | no rule and no answer = pending "asked in Needs your input" (with the last reviewer comment), also while the defect is unresolved; `unavailable` with no closed MOSS PR |
| `regression.during-test` (R1) | How many defects found while the feature was in test were regressions? | `delivery-defect` rows created before their feature's first Done or Validated (or the feature not delivered yet) with the Regression field set; each defect key once (its first feature by key) | k / n with the Wilson interval (`kind: rate`, lower is better): k = Regression Yes (any case), n = Regression set | left out: "Regression not set"; "created after delivery: see R2"; the feature's transitions unreadable; the feature's current status Rejected ("rejected, not delivered"); `unavailable` `NOTHING_TO_MEASURE` with n = 0 |
| `regression.after-delivery` (R2) | Did a delivered feature cause a regression? | features of the release after the filters | k / n with the Wilson interval (`kind: rate`, lower is better): a delivered feature (first Done or Validated set) is a hit with ≥ 1 attributed (§ 5.3) Regression = Yes defect created after its first Done or Validated, else a miss; `regressions` = attributed regressions in total, `byFeature` = per delivered feature (0 included). Defects are the release's `delivery-defect` and `delivery-customer` rows, one per key. Reason lists each defect with its method, e.g. "2 regressions after delivery 2026-10-20: BCIN-6160 (jira: parent in BCIN-6000's family), BCIN-9003 (causation: introducing PR server#12147 carries BCIN-6100, in BCIN-6000's family)"; detail `regressions` [{ key, method }] | not delivered = pending "not delivered yet"; transitions unreadable = left out; current status Rejected = left out "rejected, not delivered" (never pending forever); a defect created before delivery never counts (it is R1's); `unavailable` with no delivered feature |
| `customer.by-feature` | Which features do customer defects come from? | the release's customer defects, one per key, created on or after 2026-10-01 (§ 5, `CUSTOMER_CUTOFF` in `lib/delivery/customerCutoff.mjs`, UTC midnight): its `delivery-customer` rows, its `delivery-defect` rows with Affected Customers set or `ai-escaped`, and the defects only a `delivery-causation` row names whose introducing PR maps to a feature of the release | count = k = mapped, n = units, `notMapped` = n − k, `byFeature` (0 included), `byMethod` { causation, jira, blame } (`kind: count`). A mapped unit is a hit with detail { featureKey, method }, reason e.g. "BCIN-6160 → BCIN-6000 · jira: parent in BCIN-6000's family"; a not-mapped unit is a miss with its reason, e.g. "BCIN-9001 not mapped: parent BI-961 is outside the 26.12 population (a release bucket does not count); no validated introducing PR and no link to a feature in 26.12; blame: not fixed yet" (T8: a customer defect's not-mapped reason ends with what blame found) | under a dimension filter only the units mapped to a feature still shown remain (a not-mapped defect belongs to no feature); `unavailable` with no customer defect |
| `attribution.checked` | Are the attributions right? (§ 5.3 sampling, owner 2026-11-24) | the sampled attributions of every sample of the release: "Check a sample" (POST `/api/delivery/sample`) draws up to 5 features at random from those with ≥ 1 R2 or customer attribution, seeded (a random 32-bit seed, stored) and appended to `delivery-samples.jsonl` with every attribution of the drawn features (a pair both R2 and customer attribute is one, kept as R2); each becomes a `delivery-sample` row, id `delivery-sample:<release>:<sample at>:<defect>:<feature>`, derived on read and never stored | k / n with the Wilson interval (`kind: rate`, higher is better): the owner's answer on the card "Did &lt;feature&gt; cause &lt;defect&gt;?" is `facts.attributionCheck` on that row (`corrections.jsonl`, with free text): right = hit, wrong = miss; `byMethod` { causation: { k, n }, jira: { k, n }, blame: { k, n } } (the tile lists a method only once something of it was checked); `latestSample` { at, answered, total } of the newest sample. Reason e.g. "Did BCIN-6000 cause BCIN-6160? jira: parent in BCIN-6000's family · created 2026-10-25, after delivery 2026-10-20 · sample 2026-11-24 · you answered right (“checked the PR”)" | unanswered = pending "asked in Needs your input" (cards only for the latest sample of each release); can't tell = left out "you could not tell"; a new sample is refused (409) while the latest one has an unanswered card; under a dimension filter only the units of a feature still shown remain; `unavailable` `NOTHING_TO_MEASURE` with nothing answered right or wrong |

Stage time is one result per stage (spec § 5 names it `delivery.stage-time`), so each stage shows its
own median, n and units.

**Defects (T3).** The `delivery-defect` lane holds one row per defect × feature × release; a defect
joins by `parent` (its parent is a family member) or by `link` (it is linked to the feature or a
family member), parent first. The kind, AI tested, project and feature filters apply to the defect's
feature, never to the defect itself. Golden case (frozen 2026-11-24): BCIN-6386 has 14 linked defects,
6 Done and 8 Will Not Fix, all "Found by new feature testing" and created before its Done of
2026-11-24, so rework.count = 6 and R1 = 0 / 14.

**PRs (T4).** The `delivery-pr` lane holds one row per (PR, defect key) × release, source kind
`delivery-github@<release>` under the same receipt. PRs come from read-only `gh search prs` over
`githubOwners`, up to 5 keys ORed per query with `in:title`, at most 30 searches in any 60 s; a hit
counts for a key only when its title carries the key as a whole token. A MOSS PR is one whose author
is `mossLogin`; `mossLabel` is recorded, not required. A merged PR's `mergedAt` is its `closedAt`.
A defect that is resolved with no open PR, and whose cache entry was searched at or after its
`resolutiondate`, is settled: its PRs come from the cache (`cache/delivery-prs.json` under the data dir)
and it is not searched again. A search that hits the 100-result limit (`GITHUB_SEARCH_LIMIT`) may have
dropped PRs, so its keys are not cached and are searched (and warned about) again next read. A cached
record with a repo that is not owner/name or a PR number that is not a positive integer drops its entry. A gh failure (403, 429,
any error) stops the searches and makes the receipt `partial`; keys not searched keep their cached or
stored PR rows, so a partial read never retires them. Likewise a Jira search that does not complete
(family, defect, linked or customer) carries the release's stored `delivery-defect` (family or defect
search) or `delivery-customer` (customer search) rows it did not re-emit, and a feature whose changelog
fails keeps its stored transitions and first instants (and, after a partial family read, its stored
family keys). Golden case (frozen 2026-11-24): BCIN-6386's
6 Done defects split MOSS 5 (10864, 10866, 10875, 10887, 10936) and by hand, MOSS PR closed 1 (10865);
rework.time median 1.25 d, p75 1.69 d (n 6); moss.wasted 5 / 12 (#1900, #25611, #1898, #1916 closed and
#1927 open, all on Will Not Fix defects).

**Close reasons (T5).** Each closed (unmerged) MOSS PR row carries `closeComment`: the last comment not
from a deploy, CI or scan bot (`webbuilder_mstr`, `aws-security-agent`, or any login ending in `[bot]`), trimmed, whitespace collapsed,
at most 300 characters, with its author and `createdAt`; null when none qualifies or the read failed.
It comes from one read-only `gh pr view <n> -R <repo> --json comments` per PR (core API, not paced by the
search pacer, at most 4 at once), cached with the PR so a closed PR is read once. A failed read is a
`GITHUB_COMMENTS_FAILED` warning (receipt `partial`) and is retried on the next collect. The PRs no rule
settles become "Why was MOSS's PR closed?" cards in Needs your input (the PR, the defect with its summary
and resolution, the feature, the close comment; the five codes and a required free-text reason); the
answer is one correction per row, and the scorecard writes nothing to Jira or GitHub. Golden case
(frozen 2026-11-24): defect not valid 4 (#1900, #25611, #1898, #1916), replaced 1 (#939), asked 1 (#944);
answering #944 "other" gives other 1, asked 0.

**Attribution (T6, § 5.3 methods 1 and 2; T8, § 15 method 3).** A defect goes to the first method that matches, and every
attribution records its method (never counted without one):
1. **causation**: a `delivery-causation` row (one per `output/customer-defect-analysis/<KEY>/analysis/causation.json`
   under the data root, schema 1 or 2) names a validated introducing PR, and a Jira key in that PR's title
   is a feature or a member of its family. Validated = `changeStatus: proven-regression` and exactly one
   candidate change with role `introducing` (with `withinFirstBadWindow` true when the field is present)
   and a GitHub pull URL in one of `githubOwners` (any other owner is `foreign-repo`, never read); related,
   suspected, unresolved or anything else never attributes and is counted in the collect notes by reason. The title comes from one read-only `gh pr view <n> -R <repo> --json
   title,number,url`, cached in `cache/delivery-pr-titles.json`; a failed read is `GITHUB_TITLE_FAILED`
   (receipt `delivery-causation` partial) and the row has no keys until a later read succeeds.
2. **jira**: the defect joined a family (`delivery-defect` rows: parent or link), or its parent or a
   linked issue is a feature or a family member (`delivery-customer` rows carry `parent` and `linkKeys`).
   A parent outside every population family (a release-bucket Feature such as BI-961) never attributes.

R2 also needs the defect created after the feature's first Done or Validated: the first candidate whose
feature was delivered before the defect was created wins. Attribution always runs against every feature
of the release, so a filter never moves a defect. The `delivery-customer` lane holds one row per defect ×
release from one Jira search per release (`issuetype = Defect AND ("Affected Customers" is not EMPTY OR
labels = ai-escaped) AND created >= <the later of 2026-10-01 and the day of the release's earliest first In Progress> AND project in
(<the features' projects>)`, kind `delivery-jira@<release>`).

3. **blame** (T8, SPEC-feature-delivery § 15, owner go 2026-11-26), after causation and jira: a
   `delivery-blame` row (one per customer defect × release, kind `delivery-github@<release>`, retired with the
   release's PR rows) lists the defect's merged fix PRs (title carries the key, at most 5, oldest merge first)
   and the changes that last touched the lines they changed, blamed at each fix PR's merge base: the
   removed or replaced old-side lines of each patch (SZZ; an insertion blames nothing); added files, files
   that only add, files without a patch, tests, lock files and `.md` are left out (at most 20 files a PR, 100 lines a
   file). A change counts only when committed before the defect was created; its Jira keys (merged PR
   title, else commit headline) reach a feature through the family or a family defect ("a defect of
   <feature>"). The feature with the most blamed lines wins (ties: lower key). Reason e.g. "fix
   server#14314 changed 3 lines; 2 last touched by server#12001 (BCIN-6101, in BCIN-6000's family) and 1
   more change". Population: the release's customer defects with a resolution that are not family defects.
   Reads are read-only (REST GET with a jq projection, GraphQL queries with raw variables), at most 2 PRs at
   once, the search through the § 4 pacer and PR cache; each merged PR's result is cached in
   `cache/delivery-blame.json`. A failed search or PR is `GITHUB_BLAME_FAILED` (receipt partial) and the
   defect keeps its stored row; a transient failure stops the PRs not started yet.

## 4. How we know the numbers are right (Stage 1)

1. **Definition tests:** each metric function has table-driven unit tests with
   hand-computed inputs, including 0/0, all-pending, unknown dimensions, a defect with both
   labels, and legacy verify labels.
2. **Answer key:** a frozen, sanitized slice of real data (about 3 days of `~/Work/qa-runs`,
   plus recorded Jira and GitHub responses) with expected numbers **hand-counted and signed
   off by you**. A reconciliation test compares the code against it, so any change that
   moves a number breaks the test.
3. **Runtime invariants on every refresh:** k ≤ n; settled + pending = total; the fix funnel
   never increases; triage classes sum to the failed TCs per day and match the summary JSON
   `failed`; per-label ledger counts equal a direct Jira JQL `total`. A failed check marks
   the affected tiles **check failed** instead of showing a number silently.
4. **Traceability:** every number drills down to its rows, and every row links to its source
   (file + hash, or URL). `status --trace <metric-id>` prints them. For the first two weeks,
   spot-audit 10 random rows per metric.

## 5. Stage placement and open items

| Item | Stage |
|---|---|
| This catalog, result states, quarantine, definition tests, answer key, invariants, trace | **Stage 1** (in the `ledger-core` spec) |
| Per-skill scorecard at the top, observed recall | **Stage 1** |
| Recall against escapes for New feature test (`escape.recall`, `escape.by-step`, `escape.by-code`) | **Stage 3, built** (SPEC-stage-3; truth = owner-confirmed escapes, not golden sets) |
| Defect-filing recall | **Dropped** (SPEC-stage-3 decision 2: covered by the two function recalls) |
| Cost per success, model comparison | **Stage 2, built** (§3 "Cost per success"; `RECEIPTS_SINCE` 2026-11-16) |
| `verify.coverage` eligible-set rule | **Stage 1**: defects resolved Done where you are QA Owner (`cf[10520]`) on the defect or its linked feature (approved 2026-11-14). **Since 2026-11-27** (SPEC defect-verify-auto-mode B2) the owner is any account of the QA consumption team roster (`lib/qa-owners/consumption.json`, Jira filter 30581): the owned search is `cf[10520] in (<roster>)`, `= currentUser()` only when the roster is empty. The tile names its scope (*QA consumption team (n owners)* or *you only*, from the latest `jira` receipt's `ownerScope`; a receipt without it read only yours) |
| `author.contract-coverage` | Stage 1 where the contract is on disk, otherwise `unavailable` |
| `plan.coverage` with the human-approved plan as "expected" | **Stage 1** (needs the frozen AI draft, §7) |
| `plan.coverage` / `run.detection` against independent golden expected sets | **Deferred** (SPEC-stage-3: escapes give independent truth at no up-front cost) |
| `run.detection` scored against confirmed escapes, per feature | **Built** (SPEC-nft-authentic §4.4, 2026-11-17) |
| Review queue and corrections (§7) | **Stage 1** |

## 6. Is an AI-claimed defect real? (truth for `defect.precision`)

Survey on 2026-11-14 of the 20 AI-labelled defects since the cutoff: **16 are resolved "Done"**,
3 are "Will Not Fix" and 1 is open. "Done" is used for real and non-real defects alike, so
resolution alone can't decide. **No new label is needed.** Genuineness comes from evidence,
in this order; the first rule that matches wins:

*Positive evidence* = a merged PR in `mstr-kiai/*` whose title names the key, **or** the
`ai-verify-pass` / legacy `ai-fix-confirmation` label.

**Rules since 2026-11-17 (owner; SPEC-nft-authentic §4.5): a defect is real unless it is archived or
resolved Won't Fix.**

| # | Condition | Verdict |
|---|---|---|
| 1 | Your correction in the review queue (§7) | as you set it |
| 2 | The issue is **archived** (§6a) | `real` with positive evidence, otherwise `not-real` (you confirmed that false ones get archived) |
| 3 | Resolution Will Not Fix **and** positive evidence (a conflict) | `unconfirmed` → review queue, never auto-resolved |
| 4 | Resolution Will Not Fix | `not-real` |
| 5 | Anything else: open, Done, Duplicate, Not Reproducible | `real` |

*Superseded rules (2026-11-14 to 2026-11-17): unresolved = pending; Duplicate or Not Reproducible =
not real; Done or Will Not Fix without evidence = unconfirmed.*

*Order fixed 2026-11-14 while writing the tests: the first draft put "positive evidence" before
"unresolved" and before conflicts, which contradicted both "pending while unresolved" and
"conflicts are never auto-resolved". Code: `scripts/lib/metrics/genuineness.mjs`.*

Survey result under these rules: 12 of the 16 "Done" are `real` by rule 5 (8 with a merged
PR, 9 verified, some both), and 4 go to the queue. One conflict (Will Not Fix + verified)
also goes to the queue, because a conflict is never auto-resolved.

### 6a. Archived defects

Jira search does **not** return archived issues, and the archive export API needs Jira
admin rights plus a Premium licence and delivers a CSV by email, so the collector can't use
it. Instead:

- **Remember every key once seen.** Every AI-labelled key from any search, local evidence
  (Jira Bot posts and hand reports in `~/Work/qa-runs`, qa-test-run findings) or the
  one-time import below is stored permanently in the ledger.
- **Detect disappearance.** A stored key missing from a complete label search is fetched by
  key. If that read says archived, or the issue is no longer readable while its project is,
  the defect is marked `archived` (rule 4). A failed or partial search never marks
  anything archived.
- **One-time backfill of history:** before qa-progress is deleted, import the AI-label issue
  keys it recorded (its `output/qa-progress` store, which stays on disk) and grep
  `~/Work/qa-runs` for Jira keys. That recovers defects that were archived before the
  scorecard existed.
- Anything archived and never seen by any of these sources is invisible. The coverage table
  says so.

## 7. Correcting and adding data (review queue)

Some truths aren't in any system: ambiguous defects, PRs that can't be joined to a TC, plan
scenarios that can't be matched, risky changes you approved in chat. The dashboard has a
**Needs your input** queue:

| Queue item | You answer |
|---|---|
| Defect `unconfirmed` or in conflict (§6) | real / not real, plus an optional note |
| Possible-prod call unsettled for 7+ days (one question per TC, covering all its unsettled calls; grouped by latest call day, with one bulk answer per day) | product issue / not product, with a required reason (owner 2026-11-15) |
| Fix PR not joined to any TC | which TCs it fixes, its kind (fix / authoring), human-assisted yes or no |
| Risky change in a PR with no approval file | approved / not approved |
| Plan scenario match unclear | same scenario / different |
| Any metric row you think is wrong | override the row's verdict, with a required reason |

Rules:
- A correction **never edits source data or Jira**. It's a separate append-only record:
  who, when, which row, old → new, reason. The latest one wins.
- Corrected rows show a **corrected** marker, and every metric shows how many of its rows
  were corrected. For `run.detection.*` and `escape.recall` a unit counts as corrected only when
  your answer changed its outcome; answers that change nothing are listed but not counted
  (SPEC-data-accuracy §4.4).
- Corrections can be exported and imported as JSON, so they survive a rebuild and you can
  edit them in bulk.
- Making future data easier (Stage 1 follow-ups, each needs your OK because it changes another
  skill): qa-test-plan freezes the raw AI draft before review, and the Fix Bot and
  qa-wdio-fix-jobs always write the `ai-qa/v1` results block (TCs fixed, approved
  assertion changes) into the PR body.

## 8. Where the data is stored

| What | Where | In git? | Rebuildable? |
|---|---|---|---|
| Ledger (claim rows, source receipts, seen-key registry) | `output/harness-scorecard/ledger.sqlite` in the **primary checkout** on HANM8031-B (`QA_SKILLS_MAIN_ROOT` overrides) | no (`output/` is ignored) | yes: re-run `collect` from the sources, **except** keys that were later archived |
| Corrections (your answers) | `output/harness-scorecard/corrections.jsonl`, append-only; the **only** store of corrections (never copied into the ledger, so rebuilding the ledger can't lose them) | no | **no**: this is your judgment. Back it up (`run.sh corrections export --out <file>`) |
| Raw source copies per refresh | `output/harness-scorecard/receipts/<date>/` (hashes and small snapshots, never credentials) | no | n/a |
| Answer-key test fixture (sanitized) | removed with the Grok sources (2026-11-22); the answer-key numbers are kept in `answer-key.md` | n/a | n/a |
| Stage 2 cost answer-key fixture (synthetic, hand-computed) | removed 2026-11-27 (SPEC-records-only T41): it held `session-usage` rows, which are retired. The cost rules are tested on `task-metric` rows (`scripts/test/metrics/taskCost*.test.mjs`, `taskMetricCost.test.mjs`) | n/a | n/a |
| Code, catalog, specs | `skills/harness-scorecard/`, `docs/2026-11-14-claim-ledger/` | yes | n/a |

The ledger and corrections stay on that machine. Nothing is sent to an external service
except the read-only Jira and GitHub queries themselves.
