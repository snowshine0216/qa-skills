# Stage 1 — Baseline snapshot: metrics, formulas, sources

Status: draft for owner review, 2026-11-14. Parent: `docs/proposals/2026-11-14-claim-ledger-agent-scorecard.md` §10.
Scope: **read-only**, data that already exists. No new capture, no Jira or GitHub writes.
Window: 2026-10-01 → snapshot date (Asia/Shanghai).

Every metric shows `k / n`, a Wilson 95% CI, and its **coverage** (how many items had
the data needed). A rate whose inputs are missing is `unavailable`, never 0.

---

## Workflow A — Grok automation pipeline (end-to-end)

### A.1 The stages and where each one leaves evidence

```
A0 Jenkins daily run ─► A1 Review Bot triage ─┬─► A2 Test Bot hand repro ─► A3 Diagnose + Jira Bot ─► A4 Dev outcome
                                               └─► A5 Fix Bot: plan ─► approve ─► local 3/3 ─► PR ─► merge ─► A6 stays green
```

| Stage | Evidence on disk / in systems | Key fields |
|---|---|---|
| A0 Jenkins run | `~/Work/qa-runs/<date>-{afternoon,reporteditor}/*summary.json` | jobs, passed, failed, unstable, notAssessed, per view |
| A1 Review triage | same summary JSON: `classifications[]` / `scriptFailures` / `prodFailures` / `possible_prod_pack` / `script_pack` / `class_counts` (shape varies by day) | class, job, build, spec, testIds, handTo (Test or Fix) |
| A2 Hand repro | `~/Work/qa-runs/*/HAND-REPORT.md`, `REPORT.md`, `HAND-*.md` summary tables | verdict per TC: PASS (CI = script), FAIL PRODUCT, BLOCKED, INCONCLUSIVE, ENV HOLD, SKIPPED_KNOWN |
| A3 Filed defect | Jira, labels `ai-discovered` / `ai-filed`, projects BCIN, BCDA | key, created, TC ids in description |
| A4 Dev outcome | Jira status and resolution | accepted / rejected / pending |
| A5 Fix | `output/qa-wdio-fix-jobs/<run>/` (93 runs), `~/Work/qa-runs/*/OWNER_SUMMARY.md`, `IMPLEMENT_SUMMARY.md`, `PUSH_SUMMARY.md`; GitHub PRs | plan, approval gate, local reruns, PR number |
| A6 Stays green | later days' summary JSON (is the TC or job still in the failed list?) | first green build, re-fail date |

Join key across stages: **TC id** (`TC70781_08`, `BCIN-9016_03`) plus Jenkins job name.

### A.2 Metrics

**Product-defect finding**

| Metric | Formula | Notes |
|---|---|---|
| **Triage precision (prod)** | TCs triaged *Possible prod* whose hand verdict is FAIL PRODUCT ÷ TCs triaged *Possible prod* with a **conclusive** hand verdict | Conclusive = PASS or FAIL PRODUCT. BLOCKED and INCONCLUSIVE go to fallback |
| **Hand flip rate** | hand verdict ≠ triage class ÷ hand-checked TCs, shown as a flip matrix (Script→Product, Product→Script, …) | Shows where the Review Bot is weakest |
| **Prod defect precision (end-to-end)** | Jira defects labelled **`ai-discovered` or `ai-filed`** (counted once) **confirmed real** ÷ those defects **settled**, from **every workflow** (Grok pipeline, qa-test-run, other), split by label and workflow | *Confirmed real* and *rejected* are defined in §C. Still-open defects are pending: excluded from n and shown separately. The authoritative definition is `defect.precision` in [METRICS-CATALOG.md](METRICS-CATALOG.md) |
| **Defects per run** | AI-filed defects ÷ daily runs reviewed | Context, not a quality score |

**Misclassification (product issue labelled script, false alarm or env)**

A product issue counts as *misclassified* when it was first classed Script, False alarm,
Env or Known and later proven to be product by **any** of these:

1. **In-pipeline flip:** a hand verdict of FAIL PRODUCT on a TC that triage had classed Script or Env.
2. **Fix Bot bounce:** the Fix Bot plan concluded product, not script (for example
   `SCRIPT not possible prod`, or a plan halted with a product reason).
3. **Late defect:** a Jira defect, AI- or human-filed, created within 30 days that names a TC
   id or spec the pipeline had classed Script or False alarm, or whose fix PR was abandoned.

| Metric | Formula |
|---|---|
| **Misclassified-product rate** | misclassified product issues ÷ all product issues found (confirmed product + misclassified) |
| **Prod recall (pipeline)** | product issues the pipeline called product at triage ÷ all product issues found |
| Split by source | 1 / 2 / 3, so you can see whether misses are caught inside the pipeline or only later |

Limitation: source 3 only finds misses that someone filed later. True recall is only
measurable with a golden set (Stage 3).

**Fallback (the pipeline could not decide)**

| Metric | Formula |
|---|---|
| **Fallback rate** | (BLOCKED + INCONCLUSIVE + ENV HOLD + not assessed) ÷ failed TCs handled |
| **Fallback by reason** | credentials / missing fixture / sandbox or launch / env down / known issue / owner STOP |
| **Human escalation rate** | items needing an owner decision beyond the standard approval gates ÷ items handled |

**Automation-script fix**

Funnel, one row per TC handed to the Fix Bot:

```
handed to Fix → plan written → plan approved → implemented → local 3/3 → PR opened → merged → stays green
```

| Metric | Formula | Notes |
|---|---|---|
| **Fix success ratio (end-to-end)** | TCs that **stay green** ÷ TCs handed to Fix | Stays green = passes in the next 3 daily runs after merge, and isn't re-failed within 14 days |
| Step conversion | each step ÷ previous step | Shows where fixes die (approval? local 3/3? CI?) |
| **Local-only success** | local 3/3 ÷ implemented | What the bot *claims*. Compare with end-to-end to get the false-fix gap |
| **False-fix rate** | TCs merged as fixed that re-fail within 14 days ÷ TCs merged as fixed | |
| **Unauthorized update ratio** | fix PRs with ≥1 unapproved risky change ÷ fix PRs | Risky change = assertion removed or loosened, baseline/screenshot changed, test skipped, timeout/retry/sleep added, product code touched. *Approved* = listed in that run's approved assertion table (OWNER_SUMMARY "Assertion table") |
| Turnaround | median days from first red to stays-green | |

Why it's hard, and how this handles it: the TC id is the only join between the PR and the
next days' Jenkins results. The PR is matched to TCs through, in order: the `ai-qa/v1` results
block in the PR body → TC ids in the fix run's `fix_plan.json` → TC ids in the PR title or
branch. A PR matched to no TC is listed as `unjoined`, not dropped.

**Pipeline health context (not quality scores)**

Daily pass rate = passed ÷ jobs, per view (CustomAppWebTest, SubscriptionWebTest,
LibraryHome, ReportEditor), shown as a trend.

---

## Workflow B — individual skill calls

| Skill | Unit | Metrics (formula) | Source |
|---|---|---|---|
| **qa-test-plan** | feature plan | plans drafted; approved; **plan acceptance precision** = scenarios kept or edited ÷ scenarios drafted (only where both the draft and the approved plan are on disk, else `unavailable`); defects later found on the feature with no planned scenario (plan miss) | `output/qa-test-plan/<KEY>/` (≈11 features), Jira |
| **qa-test-run** | test case | executed / pass / fail / blocked; **finding precision** = findings with verdict real or duplicate ÷ findings with a verdict (false-alarm = FP); **filed-defect precision** = confirmed real ÷ settled (§C) | `output/qa-test-run/<KEY>/runs/*/test-results.md` (≈8), Jira |
| **qa-wdio-fix-jobs** (direct calls, outside Grok) | fix run | same fix funnel and unauthorized ratio as Workflow A; furthest stage reached (plan halt / approval gate / implemented / CI green / PR) | `output/qa-wdio-fix-jobs/` (93 run dirs), GitHub |
| **qa-wdio-author** | automation PR | PRs opened / merged; TCs authored ÷ TCs planned; CI green on first run; human-assisted share (owner-confirmed, ADR-0045) | GitHub PRs, qa-progress confirmations |
| **fix-confirmation (RTT verify)** | defect handed to AI verification | **Verify-pass precision** = `ai-verify-pass` defects not reopened within 30 days ÷ `ai-verify-pass` defects ≥30 days old. **Verify block rate** = `ai-verify-block` ÷ (`ai-verify-pass` + `ai-verify-block`), with block reasons taken from the AI comment where present. Not-reproducible passes are shown separately | Jira `ai-verify-pass`, `ai-verify-block` (legacy `ai-fix-confirmation`) |
| **Escapes** | customer defect | escapes on features that went through qa-test-plan or qa-test-run ÷ all defects on those features; `ai-escaped` count | Jira |

The same TC can appear in both workflows (a Grok run, then a direct `qa-wdio-fix-jobs`
call). Each fix outcome is counted once, under the workflow that opened the PR.

---

## C. What gets counted. **Please review: is anything missing?**

### Jira labels

| Label | What I count it as | Used in |
|---|---|---|
| `ai-discovered` | AI found the defect | A3/A4 prod precision, qa-test-run |
| `ai-filed` | AI wrote and filed the Jira | A3/A4 prod precision |
| `ai-assisted` | AI helped a human find or file it | shown separately, **not** in AI precision |
| `ai-verify-pass` | AI verified the fix successfully (RTT) | verify-pass precision, verify block rate |
| `ai-verify-block` | AI could not verify because something was missing (credentials, env, fixture, build, info) | verify block rate (a fallback), block reasons |
| `ai-fix-confirmation` *(legacy)* | old name for a successful AI verification, used before the rename | counted as `ai-verify-pass`, flagged `legacy` |

Window for the verify labels: a verified defect is often *created* before the cutoff, so
these two labels use `resolved >= cutoff` (pass) and `updated >= cutoff` (block) instead
of the created date.
| `ai-escaped` | defect the AI QA should have caught | escapes, misclassification source 3 |

Jira scope: **any project**, issue type Defect, **created on or after the cutoff**
(default 2026-10-01 00:00 Asia/Shanghai). No owner tracking label is used for scope.
Customer escapes are Defects with *Affected Customers* set, in any project.

### "Confirmed real": the ground truth for AI-filed defect precision

When the AI files a defect, the AI is *claiming* "this is a product bug". The claim is
only proven when the people who own the product (dev, PO or triage) resolve the issue.
The resolution says whether they agreed:

- **Confirmed real (TP):** they fixed it, so the AI was right.
- **Rejected (FP):** they closed it as not a bug, a duplicate or not reproducible, so the
  AI was wrong or added noise.
- **Pending:** still open. Not counted yet, so a fresh defect doesn't count as right or wrong.

It feeds two metrics only: **prod defect precision** (Workflow A, Grok pipeline) and
**filed-defect precision** (qa-test-run). Example: 10 AI-filed defects, 6 Fixed, 2 Not a
Defect, 2 open → precision = 6 ÷ 8 = 75%, with 2 pending.


| Bucket | Resolutions (my guess) |
|---|---|
| **Confirmed real (TP)** | Fixed, Done |
| **Rejected (FP)** | Not a Defect, Works as Designed, Duplicate, Cannot Reproduce |
| **Excluded** | Won't Fix (real but not fixed: counted TP for *finding*, flagged), open or in progress (pending) |

### GitHub

| Signal | Rule |
|---|---|
| Repo / author | `mstr-kiai/web-dossier`, author `xuyin_mstr` |
| Label | `Test Automation` |
| Fix PR | branch `fix/QAC-569-*` or title starting `QAC-569;` |
| Authoring PR | branch `qa/*` or title `<KEY>: WDIO coverage` |
| TC list | `ai-qa/v1` results block in the PR body |

### Local verdict vocabulary (normalized)

| Raw (as found) | Normalized |
|---|---|
| `PASS`, `PASS SCRIPT`, `PASS product / CI = SCRIPT` | `hand-pass` (CI failure was the script) |
| `FAIL PRODUCT`, `PRODUCT`, `Possible prod failure` | `product` |
| `SCRIPT`, `SCRIPT/oracle`, `SCRIPT not Possible prod.` | `script` |
| `BLOCKED`, `BLOCKED:` | `fallback:blocked` (+ reason) |
| `INCONCLUSIVE` | `fallback:inconclusive` |
| `ENV HOLD`, `PRODUCT/ENV HOLD` | `fallback:env` |
| `SKIPPED_KNOWN` | `known` (excluded from n) |

---

## D. Data-quality findings (from the 2026-11-14 survey)

1. **Review Bot summary JSON has no stable schema.** The 14 files show about 10 different
   shapes (`overall` vs `counts` vs `failed`; `classifications` vs `scriptFailures` vs
   `class_counts`). Stage 1 needs one normalizer per shape. **Recommendation:** fix a
   `qa-review/v1` contract in the Review Bot prompt now, so new days need no new parser.
2. **Not every day has a summary JSON on the Mac.** The authoritative copies live in the
   bot's `/workspace/reports/`. Missing days show as coverage gaps.
3. **Owner approvals happen in Grok chat**, not on disk. The "plan approved" step is only
   measurable where an `approval.approved` field or an OWNER_SUMMARY gate exists.
4. **Model info is sparse.** It is present in some `qa-wdio-fix-jobs` events
   (`attempt-start*.json`, `model-routing-receipt.json`) and as `code_engine` (off, codex or
   cursor) in some Grok summaries. Stage 1 shows model coverage %; Stage 2 fixes it.

## E. Output

One snapshot report:
1. headline tiles per workflow;
2. the Workflow A funnel and flip matrix;
3. the per-skill table;
4. drill-down rows (TC → triage → hand → Jira or PR → outcome) with links;
5. a coverage table (what was missing, per source).

Numbers come from a deterministic normalizer and aggregator. The narrative is written by an
agent, per the repo rule against script-generated reports.

Prototype: `docs/2026-11-14-claim-ledger/prototype/` (sample data, Strategy orange theme,
SF font stack). Serve the worktree root and open `/docs/2026-11-14-claim-ledger/prototype/`.

## F. Refresh, time span and drill-down

### How the data stays current

| | Design |
|---|---|
| **Store** | The collector writes **claim-level rows** (one per TC, defect, PR or verification) into an append-only local store, with a source receipt per read. The dashboard only reads that store |
| **Scheduled refresh** | **Twice daily, after each Grok review** (default 12:00 and 18:30 Asia/Shanghai; configurable), via launchd on HANM8031-B. It must run on that Mac because only it reaches Jenkins and holds `~/Work/qa-runs` |
| **Manual refresh** | A "Refresh now" button on the local dashboard, plus a CLI verb. Both run the same collector, then reload. The bar shows "data as of", and the Sources drawer shows a per-source OK / partial / failed status |
| **What each refresh reads** | Local files: only new or changed ones (path + hash). Jira and GitHub: new items **plus every still-pending item**, because outcomes arrive later (a defect resolves, a merged fix passes its 14-day window, a verify-pass reaches 30 days) |
| **Why not more often** | The Grok reviews run once or twice a day. Polling hourly would add load without adding data |

### Changing the time span

- Every metric is computed in the page from the claim rows, so changing the span **recomputes
  everything instantly with no re-collection**. Presets: 7 days, 30 days, since cutoff, and
  custom dates. The span is kept in the URL, so a view can be shared.
- A row's date is **the date of the AI's action** (the triage day, the filing day, the
  verification day). An outcome that arrives later still counts toward that day.
- The earliest date is the cutoff (2026-10-01). Earlier data needs a one-off backfill run.

### Drill-down

- **Breakdown:** any metric split by Jira project, Jenkins view, Jenkins job, model or week.
  Example: *AI-verified defects by Jira project* answers "which project has the most AI
  verified defects". Rates show k/n with a 95% CI, and counts show bars.
- **Filter to this:** turns a breakdown row into a dashboard-wide filter, shown as a
  removable chip. Filters combine with each other and with the time span.
- **TC drill-down:** one row per pipeline TC with its outcome. The real build links each row
  to the Jenkins build, hand evidence, the Jira issue and the PR.
- New dimensions (for example feature key, release or bot) are a field on the claim row plus
  one label. No new page code is needed.
