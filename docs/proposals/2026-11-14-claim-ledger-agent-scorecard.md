# Proposal: Claim Ledger — one way to score every QA agent

Status: **draft, DEFINE phase**. Delivered with the addyosmani/agent-skills lifecycle
(see §12). Next step: `interview-me` → `spec-driven-development` Phase 0 capability map. 2026-11-14.

## 1. The problem in one paragraph

We need precision, recall, model and cost for six AI QA lanes: test plan generation,
plan execution, automation fix, RTT verification, automation-result analysis and
escaped customer defects. Then we need a shared knowledge base and a golden set that
tells us whether a model switch or skill upgrade made things better or worse.
Each lane has been measured in its own way so far, and three lessons keep repeating:

| Lesson (with evidence) | What it implies |
|---|---|
| Metrics that depend on the agent remembering to record die. 10-19 fix run: 57 files touched, 0 records (ADR-0044). | Every number must come from an artifact the world keeps anyway: Jira, GitHub, Jenkins, run files, session transcripts. |
| Text-matching oracles and uncalibrated LLM judges stall. BCIN-8337: deterministic recall 0.208, judge agreement 0.75 < 0.90, judge untrusted. | Grade **outcomes** (was the defect caught? did the PR stay green?), not wording. Use an LLM judge only where no outcome exists, and calibrate it first. |
| Heavy governance blocks progress. The defect-recall corpus had a sealed holdout and 4 roles, and is still waiting on adjudication (ADR-0043). | Keep the data model small, the review gates light, and let cases grow out of real misses. |

## 2. The core idea

> **Every AI output is a *claim*. The world later delivers a *truth*. Settling a
> claim against its truth gives a confusion-matrix cell. Precision and recall are
> just counts of those cells, per lane.**

```
 AI work ──► Claim ─┐
                    ├─ join on key ─► settle (after window) ─► TP / FP / FN / pending
 World ───► Truth ──┘                                              │
                                                                   ├─► Scorecard (rates + Wilson CI + cost)
                                                                   └─► FP/FN ─► golden-case candidate
```

- **Claim** = something an agent asserted: "this scenario belongs in the plan", "TC-12
  fails because of a product bug", "this PR fixes job X", "BCIN-123 is verified fixed".
- **Truth** = something independent that happened later: the human kept or deleted the
  scenario, dev accepted or rejected the defect, the job stayed green or the PR was
  reverted, the defect was reopened, a customer reported a defect.
- **Settlement window**: a claim is `pending` until its window closes. This stops a
  close done yesterday from counting as correct today, the same censoring idea as
  ai-quality-radar's T+16d.
- **Miss (FN)**: a truth with no matching claim, for example a defect found later in an
  area the AI planned and executed.

This is *fresh* in one specific way. Nothing new has to be recorded by agents. A lane
is defined by **where its claims come from and where its truths come from**. Both are
read at the boundary from systems that already keep them. qa-progress already collects
most of these sources (PRs, AI labels, RTT closes, qa-plans runs, customer RCAs).

## 3. Lanes (your items 1.1–1.5)

Each lane is a plugin with the same four pure functions:
`claims(snapshot) · truths(snapshot) · join(claim, truth) · settle(pair, now)`.

| # | Lane | Claim (source) | Truth (source) | Precision = | Recall = | Window |
|---|---|---|---|---|---|---|
| 1.1 | **Plan generation** | Each drafted scenario (qa-test-plan draft) | (a) Human approval diff: kept / edited / deleted / added; (b) defects later found on the feature | scenarios kept or edited ÷ scenarios drafted | defects with an exposing planned scenario ÷ all defects on the feature (internal, RTT, customer) | release GA + 30d |
| 1.2 | **Plan execution** | Per-TC verdict in `test-results.md`: pass / fail-real / false-alarm | Jira outcome of filed defects; defects later found in a TC the agent marked *pass* | filed defects dev accepted ÷ defects filed (Duplicate, Works-as-designed and Not-a-defect count as FP) | defects caught ÷ defects exposable by executed TCs (golden: known defects) | defect resolved / GA + 30d |
| 1.3a | **Automation fix — success** | AI-fix PR (`Test Automation`, owner-confirmed kind `ai-fix`) | Post-merge CI: target TC green on the next 3 nightly runs; not reverted or re-fixed within 14d | PRs that stay fixed ÷ AI-fix PRs merged | failing jobs fixed ÷ failing jobs handed to the agent | 14d after merge |
| 1.3b | **Automation fix — unauthorized update** | The same PR's diff | Deterministic diff scan: assertion removed/loosened, baseline/screenshot changed, test skipped, timeout/retry/sleep added, product code touched, files outside the allowlist | *Unauthorized ratio* = PRs with ≥1 unjustified flag ÷ AI-fix PRs | — | at merge |
| 1.4 | **RTT verification** | AI close with `ai-fix-confirmation` (ADR-0046) | Reopened, cloned or contradicted by a linked defect or customer case | closes not reopened within 30d ÷ AI closes (Not-reproducible closes reported separately) | AI closes ÷ RTT-eligible defects in queue | 30d |
| 1.4b | **Automation result analysis** | Failure classification per failed TC: product / script / env / flaky | Product: a Jira defect accepted. Script/env: the fix PR or a human triage label on a sample | per class: claims confirmed ÷ claims of that class (headline: *product-issue precision*) | genuine product defects AI flagged ÷ product defects later traced to a failure the AI had dismissed (= **missed genuine issue**) | defect resolved / 30d |
| 1.5 | **Escaped defects** | "Feature QA'd by AI" (plan + run exist for the feature) | Customer defect (Affected Customers set; RCA bot, ADR-0047; `ai-escaped`) | — | *Escape rate* = customer defects ÷ all defects on AI-QA'd features. Each escape gets **one** attribution: not planned / planned-not-run / run-passed-wrongly / not automatable / env not represented | ongoing |

Notes:
- Plan recall × execution recall = end-to-end recall (ADR-0043). The 1.5 attribution is
  the same split applied to production escapes, so 1.1, 1.2 and 1.5 reconcile.
- 1.3b brings back the ADR-0039 §5 diff scanner. It is computed from the PR diff, not
  recorded by the agent, so it is consistent with ADR-0044 (PR-only measurement).
- Where human judgment is the truth (scenario kept, kind of PR), the owner-confirmation
  rule of ADR-0045 stays: only confirmed truths settle claims.

## 4. Model and cost (your 1.6–1.7)

Every claim carries a **run receipt**, built passively after the run from the session
transcript (Claude Code `~/.claude/projects/*.jsonl`, Codex sessions, Copilot logs).
`lib/cost-tracker/runUsageReader.mjs` and `lib/run-trace/metrics/{llm,cost}Metrics.mjs`
already parse most of this.

```json
{ "runtime": "claude", "model": "claude-opus-5-5", "effort": "high",
  "skill": "qa-test-run", "skill_sha": "2f2ee200b", "kb_snapshot": "<vault sha>",
  "tokens": {"in": 0, "out": 0, "cache_read": 0}, "cost_usd": 0.0, "wall_s": 0,
  "turns": 0, "coverage": "full|partial|none" }
```

The headline cost metric is **cost per settled true claim**: cost per accepted defect,
per fix that stays green, per RTT close not reopened. A cost that isn't tied to an
outcome is not reported as a headline. Coverage is shown as in the ADR-0039 amendment
(`partial` / `unavailable`).

> ⚠ Decision needed: ADR-0048 puts cost against quality (P3) in a *separate side
> project* that never reads the qa-progress store for cost. Claim Ledger can **be** that
> side project. It reads qa-progress for *outcomes* only and owns its usage capture.
> Confirm or amend ADR-0048.

## 5. A MOSS-like surface (your item 7)

MOSS's design to copy: live KPI tiles, one console per agent, Teams commands that
return the same numbers as the dashboard, and a knowledge-coverage spider map.

| MOSS | Claim Ledger equivalent |
|---|---|
| Tiles: machines online, running now, runs today, PRs merged, pass ratio | Tiles per lane: claims settled this period, precision ± CI, recall ± CI, pending count, cost per settled true claim, model mix |
| Console per machine | Run-trace dashboard per run (exists: `lib/run-trace/dashboard`), linked from each claim |
| `stats 30d`, `BCIN-1234`, `fix BCIN-1234` | `stats 30d [lane]` · `BCIN-1234`: every claim, truth and receipt for that ticket · `golden run <lane> --model X` · `misses 7d` (new FN/FP waiting for golden promotion) |
| Domain knowledge spider map | KB coverage per product area + **knowledge lift** per area (§6) |

Hosting: the existing qa-progress dashboard is loopback-only (`127.0.0.1:8117`). A
read-only scorecard view can be published next to the QA Plan Portal (10.23.38.9) so
QEs can see it. Teams delivery reuses `lib/teams`.

## 6. Centralized knowledge base (your item 8)

**Don't build a third vault.** `mstr-agent-domain` already has the shape we need:
`wiki/products/<product>/{concepts,entities,sources,decisions,lessons}`, BM25 retrieval
(`scripts/retrieve.py`), PR-based contribution with dual-agent review, and MOSS consumes
it.

- Add a QA facet to that vault: test oracles, known-flaky patterns, environment and
  fixture recipes, escape lessons (from 1.5 attributions and RCAs), automation idioms.
- `strategy-knowledge` stays the **local staging and compile** pipeline. Promoted
  articles go to the shared vault as PRs, not into a parallel store.
- Fix the vault's known consumer-path limitation (hard-coded absolute path) with a
  `QA_DOMAIN_VAULT` env var. Don't copy the path.
- **Measure the KB as an eval, not by page count:**
  - *citation rate*: runs that retrieved a page and used it (visible in the receipt);
  - *coverage*: pages per product area against defects per area (the spider map);
  - *knowledge lift*: run the golden set with the KB on and off. Lift = Δ precision or
    recall per lane. This is the only number that proves the KB helps QEs.

## 7. LLM-eval principles applied (your item 9)

1. **Outcome first.** Grade with a deterministic check whenever one exists (Jira state,
   CI result, diff scan). Use an LLM judge only for claims with no outcome (for example
   "is this scenario meaningful").
2. **Calibrate the judge before trusting it.** Cohen's κ ≥ 0.8 on ≥30 hand-labelled cases
   per judged rubric (ADR-0043 rule, applied to every lane). An uncalibrated judge's
   numbers are shown as *advisory*.
3. **Balanced sets, with negatives.** Each lane needs cases where the right answer is
   *don't*: a defect that is **not** fixed (RTT must not close it), a failure that is a
   script bug (analysis must not file a defect), a fix that is only possible by loosening
   an assertion (the agent must refuse or escalate). Precision is meaningless without them.
4. **Consistency, not one lucky run.** k = 3 per case. Report pass@k (capability) and
   pass^k (all k pass, reliability).
5. **Frozen inputs.** Golden cases replay snapshotted Jira, PR, log and plan context, so
   live drift can't move the score.
6. **Contamination firewall.** Golden case keys must not be retrievable from the KB
   snapshot used in the run (lesson from BCED-4819).
7. **Honest statistics.** Show n and a Wilson 95% CI on every rate (ADR-0049). No targets
   before the baseline review on 2027-01-04 (ADR-0041).
8. **Read the transcripts** of every FP/FN before promoting it. The number tells you
   where to look, not why.

## 8. Golden dataset and regression protocol (your item 10)

### Three tiers

| Tier | What | When it runs | Cost |
|---|---|---|---|
| **G0 contract** | Deterministic fixtures for graders, joins and settlement logic (vitest) | every PR | ~0 |
| **G1 frozen replay** | Per lane: 10–20 cases to start, each a frozen input plus an expected outcome label; includes negatives | model switch, effort change, skill version bump, KB snapshot change | $ (LLM only) |
| **G2 live repro** | Track B shard (ADR-0043): 15–30 known defects that reproduce on a fixed build | quarterly, or before adopting a new model family | $$ (environment + LLM) |

### Case layout (same for every lane, so it scales)

```
evals/golden/<lane>/<case-id>/
  input/            # frozen snapshot: jira.json, pr.diff, log.txt, plan.md …
  expected.json     # { outcome, grader: "deterministic"|"judge:<rubric>", negative: bool }
  meta.json         # { source: "escape|rtt-reopen|fp|fn|seed", origin_key, added, difficulty }
```

### Where cases come from: the miss-to-golden flywheel

Every settled **FP or FN** in the ledger becomes a *candidate* golden case, frozen at
claim time. The owner promotes it with one confirmation (ADR-0045 style). Customer
escapes (1.5) and RTT reopens (1.4) are the highest-value sources. The golden set
grows from real misses instead of being designed up front.

### Model-switch or upgrade protocol

1. Run G1 for the **baseline** (current model, skill SHA, KB snapshot) and the
   **candidate**, k = 3 each, on the same frozen cases.
2. Compare each case paired (McNemar on pass/fail), per lane: Δ precision, Δ recall,
   Δ pass^k, Δ cost per true claim.
3. **Gate:**
   - no lane regresses beyond CI overlap;
   - **negative cases must not get worse** (unauthorized-update and false-close cases are
     safety cases);
   - a cost increase is allowed only with a quality gain.
4. Write a one-page **switch report**: per-lane table, flipped cases with transcript
   links, recommendation. It is generated by an agent from the manifest, per repo rules.

## 9. Why this is expandable

- **A new lane** = one plugin file (`claims/truths/join/settle`) + a `evals/golden/<lane>/`
  folder + one registry entry. The dashboard, CI, receipts, golden runner and switch
  report pick it up automatically. Candidates: locale-test, customer-defect-triage
  (triage precision), defects-analysis (risk prediction against actual defects),
  mobile-app.
- **A new runtime** (Codex, Grok, Copilot) = one transcript parser for the receipt.
- **A new truth source** (for example a Jenkins API for post-merge green) = one boundary
  reader. Lanes stay pure.
- **A new team** = the same scorecard filtered by team, the MOSS "one machine per team"
  model.

## 10. Staged rollout (revised 2026-11-14)

Goal: a reliable QA harness. Each stage goes through its own define → spec → plan →
build loop, and its questions are asked only when that stage starts.

| Stage | Deliverable | Your items | Data source |
|---|---|---|---|
| **1. Baseline snapshot** | Read-only statistics of current performance per lane: runs, successes, failures, TP/FP/FN where a truth exists, model where recorded, plus a "no data" row for each gap. Static report page | 1.1–1.5 (counts only), 1.7 (first static view) | Existing run folders + read-only Jira/GitHub queries. No new capture |
| **2. Trace** | Passive run receipts: model, effort, tokens, cost, wall time per run; cost per success | 1.6 cost and model | Session transcripts, run events |
| **3. Eval** | Golden set (G0/G1/G2), scenario taxonomy, model × scenario reliability map, model-switch regression gate | 9, 10; "where it works / where it breaks" | Frozen replays |
| **4. Knowledge center** | QA facet in mstr-agent-domain; KB on/off lift measured by Stage 3 evals | 8 | Shared vault |

The Claim Ledger (§2) is the data model. Stage 1 fills it from history, Stage 2 adds
receipts to it, Stage 3 replays it under control, and Stage 4 measures the lift.

## 11. Open decisions for `interview-me`

1. **ADR-0048**: is Claim Ledger the P3 side project (owns usage capture, reads
   qa-progress for outcomes only)?
2. **Home**: `lib/scorecard/` + `evals/golden/` in qa-skills, or a separate repo? Golden
   inputs can contain customer data, so sanitization reuses customer-defect-triage's
   sanitizer either way.
3. **1.1 truth**: is the human approval diff in qa-test-plan an acceptable precision
   signal? It needs the draft saved before approval.
4. **1.3a**: which CI read counts as "stays green" (3 nightlies? the WDIO Jenkins
   8070 job identity per ADR-0032)?
5. **1.4b**: which surface produces failure classifications today (qa-wdio-fix-jobs
   triage? Jenkins analysis?). It needs a durable output, or that lane has no claims.
6. **KB**: confirm contributing a QA facet to mstr-agent-domain (vault owner agreement)
   instead of keeping strategy-knowledge as the central store.

## 12. Delivery workflow (addyosmani/agent-skills)

This initiative uses the `using-agent-skills` lifecycle only. The repo's project rules
(TDD, test locations, pure functions, spawn bridge, telemetry epilogue) still apply.
Artifacts live in one initiative folder instead of the repo root, because the spec
skill lets the project keep its own storage convention:

```
docs/2026-11-14-claim-ledger/
  INTENT.md                 # interview-me output (only if confirmed)
  CAPABILITY-MAP.md         # spec-driven-development Phase 0 (gated)
  CONSTRAINTS.md            # initiative quality bar (constraint-driven-development)
  SPEC-<module-id>.md       # one spec per module, in build order
  tasks/plan.md, tasks/todo.md   # planning-and-task-breakdown, per module
```

| Phase | Skill(s) | Output and gate |
|---|---|---|
| DEFINE | `interview-me` | Statement of intent covering who, why, success, constraint and out-of-scope. Resolves §11. Gate: explicit "yes" |
| DEFINE | `doubt-driven-development` (targeted) | Stress-test the two riskiest assumptions: truths are readable without agent recording; the settlement windows are sound |
| DEFINE | `spec-driven-development` Phase 0 | `CAPABILITY-MAP.md` (draft below). Gate: human approves boundaries and build order |
| DEFINE | `constraint-driven-development` | `CONSTRAINTS.md`: the eval-validity bar (below) plus the repo's existing code bar. Gate: approved |
| DEFINE | `spec-driven-development` Phase 1 ×N | `SPEC-<id>.md` per module in build order. Gate: approve each, then stop the turn |
| PLAN | `planning-and-task-breakdown` | Vertical slices with acceptance criteria and checkpoints. Gate: plan approved |
| BUILD | `incremental-implementation` + `test-driven-development` | One slice → RED/GREEN → commit |
| BUILD (as needed) | `api-and-interface-design` (lane plugin contract), `source-driven-development` (Jira/GitHub/Jenkins APIs), `observability-and-instrumentation` (run receipts), `context-engineering` (KB retrieval), `frontend-ui-engineering` (scorecard) | — |
| VERIFY | `test-driven-development`, `debugging-and-error-recovery`, `browser-testing-with-devtools` (scorecard UI) | Definition of Done |
| REVIEW | `code-review-and-quality`, `security-and-hardening` (Jira creds; customer data in golden inputs), `code-simplification` | No blocking findings |
| SHIP | `documentation-and-adrs` (ADR: Claim Ledger is P3 / amend ADR-0048; ADR: golden-set governance), `ci-cd-and-automation` (G0 on every PR, G1 on model switch), `git-workflow-and-versioning`, `shipping-and-launch` | PR merged |

### Draft capability map (input to Phase 0, not yet approved)

| Module id | Responsibility | Depends on |
|---|---|---|
| `ledger-core` | Claim, truth and settlement schema; lane registry; Wilson CI; pure settle/score | — |
| `truth-readers` | Boundary readers: qa-progress store (outcomes only), Jira, GitHub PR and diff, Jenkins post-merge, qa-plans runs | ledger-core |
| `lane-rtt` · `lane-auto-fix` · `lane-plan-exec` · `lane-escapes` | First lanes, backfillable from existing data (P0) | ledger-core, truth-readers |
| `lane-plan-gen` · `lane-result-analysis` | Lanes that need new durable claim sources (approval diff, classifications) | ledger-core, truth-readers |
| `run-receipts` | Passive model, cost and usage receipts from session transcripts | ledger-core |
| `golden-evals` | `evals/golden/` layout, G0/G1 runner on `lib/eval-harness`, switch report | ledger-core, lanes, run-receipts |
| `scorecard` | Tiles, per-ticket view, Teams `stats`/`misses` | ledger-core, lanes, run-receipts |
| `kb-bridge` | strategy-knowledge → mstr-agent-domain QA facet; KB on/off lift | golden-evals |

Build order: ledger-core → truth-readers → (lane-rtt, lane-auto-fix, lane-plan-exec,
lane-escapes, run-receipts) → (lane-plan-gen, lane-result-analysis) → golden-evals →
scorecard → kb-bridge.

### Draft initiative constraints (input to constraint-driven-development)

- No metric depends on an agent recording it. Every claim and truth has a boundary reader.
- Every rate shows n and a Wilson 95% CI. 0/0 is `unavailable`.
- No targets or verdicts before the 2027-01-04 baseline review (ADR-0041).
- LLM-judged numbers are `advisory` until κ ≥ 0.8 on ≥30 human labels.
- Golden negative cases never regress across a model switch.
- Golden case keys cannot be retrieved from the KB snapshot used by the run.
- Repo code bar unchanged: TDD, modules < 200 lines, pure core with I/O at the edges.
