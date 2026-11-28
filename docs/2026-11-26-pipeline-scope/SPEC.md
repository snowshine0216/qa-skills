# Spec: Pipeline-scoped automation-review, task-metrics contract, scorecard by pipeline (V1)

Status: draft rev 3 (2026-11-26; rev 2: rounds by multijob platform version, multijobs not analyzed, version query in the scorecard; rev 3: credentials saved to `.env`, D7), awaiting owner approval.
Skills: `skills/automation-review`, `skills/harness-scorecard`, a new shared `lib/task-metrics/`, and
`skills/defect-verify` as the second adopter of the contract.

Owner decisions (2026-11-26, in the session):

- **Contract scope:** a shared library, a schema, a writer and a guard test. automation-review and
  defect-verify adopt it now. Other skills follow, one issue per skill. AGENTS.md documents the rule.
- **Cost source:** the skill writes `llm_cost_usd` itself, in its end step, from its own session
  transcripts. The scorecard reads only the metrics files for adopted skills, never their session logs.
- **Pending rounds:** a scheduled fire waits while a round is running, with a deadline. A manual run
  reviews at once and lists the pending jobs.
- **Model:** the scheduled orchestrator session moves from `claude-opus-5-5` to `claude-sonnet-5-5`.
  The judge, synth and hand agents already run on `sonnet`. The fix agent stays on `opus`.

## Objective

The owner's asks (2026-11-26), numbered as the spec answers them:

1. **Named by pipeline.** One automation-review profile per Jenkins pipeline view. The run folders,
   receipts, traces and metrics carry the pipeline id.
2. **Cost tracked per pipeline** in the scorecard.
3. **Overall plus per-pipeline** numbers for every automation-review metric in the scorecard.
4. **TC fail frequency** in the scorecard: how often each TC failed, per pipeline.
5. **Model defaults** that save cost (decision above).
6. **Metrics contract:** each skill writes its own metrics JSON (`qa-task-metrics/v1`). Metrics are
   not mined from session logs after the fact. The contract binds every skill that adopts it.
7. **Five pipelines**, each checked to be workable (Grid is new):
   `CustomAppWebTest`, `Grid`, `LibraryHome`, `ReportEditor`, `SubscriptionWebTest` on
   `tec-l-1081462.labs.microstrategy.com:8080` (`web_dossier_ci`).
8. **Filter by build number,** with the latest build per pipeline, and handle pending or running jobs.
9. **History check stays:** duplicates (R-DUP, 7 days), clearance and open calls (30 days), and the
   hand check of earlier calls.

## Findings that shape the design (live probe, 2026-11-26 11:24 Shanghai)

- **Build numbers are per job.** In one view a round's child builds range from #44 to #606, so "the
  largest build number" of a view names one job, not a round. A round is identified by the **parent
  MultiJob build** in each child build's cause (`actions[].causes[].upstreamProject#upstreamBuild`).
  A rebuild started by hand keeps the original parent cause first, so it stays in its round.
- **Every parent multijob build carries `MSTR_PLATFORM_VERSION`.** All of today's parents in the five
  views have `11.6.1200.0167`, and the old Dashboard#68 has none. This is the "build number" the
  owner means, and it links the rounds across pipelines.
- **A view is fed by several parents.** ReportEditor: `LibraryWeb_Report_MultiJob#922` (22 jobs) and
  `LibraryWeb_Subscription_MultiJob#894` (8). Grid: AGGrid#252, NormalGrid#410 and CompoundGrid#421,
  all from `upgrade_grid_auto_mcp_daily#196`. LibraryHome: three `LibraryHome_*_MultiJob`. Some
  parents live outside the view.
- **Stragglers exist.** These are jobs whose last build belongs to an old parent. Examples: Grid's
  `Dashboard_MultiJob_Perbuild#68`, which is timer-triggered and two days old, jobs started by hand
  (`E2E-Tanzu-*`, a different environment), and disabled or never-built jobs.
- **Rounds run long.** Parents take 44–267 min and start 06:35–10:49. At 11:24, the ReportEditor
  (`UICheck`), Subscription (#894) and Grid (CompoundGrid) rounds were still running. The queue was empty.
- **Grid is workable.** It has 78 WDIO jobs with the same `npm run regression-CI` → `wdio run` console
  format, `[TC…]` markers, `FAILED in chrome - file:///specs/...` and `Spec Files:` lines, and the
  same Spectre server (project `WDIO_CI`). It also prints `[DiagTrace]` and `[INFO] Automation
  data: {...}` lines, which the extractor must ignore.
- **Secrets:** build parameters (`webServerPassword`) and the console `wdio run ... --params.credentials`
  line hold passwords in plain text. D7 saves them to `.env` for reuse. Nothing new may save parameters. Console text stays redacted
  (`redactConsoleText`).
- **Today's code:** selection takes each job's `lastCompletedBuild`, with no round, date or build
  filter (`adapters/wdio-jenkins/snapshot.mjs:48-73`, `gather.mjs:19-23`). A running job gets no
  wait. Cases carry no view or pipeline in `review-summary.json` (`render/summaryJson.mjs:8-16`).
  History reads only `output/automation-review/<profile>/` (`runstate/history.mjs:119`). The
  scorecard prices automation-review from Claude transcripts (`readers/usage/runCostCore.mjs`), and
  its run-cost rows have `view: null`, so it cannot split cost by pipeline. Its `pipeline` dimension
  is `ReportEditor` or `Afternoon` (`metrics/dims.mjs:37-40`). No per-TC fail frequency exists.

## Assumptions (correct any of these at approval)

1. **Pipeline ids:** `customapp`, `grid`, `libraryhome`, `reporteditor`, `subscription`. Each profile
   has exactly one source view. `reporteditor` keeps its id and history. `afternoon` is retired: its
   folders stay where they are and are read as history, split by each case's `source` view.
2. **Jira config** for the new profiles is copied from `reporteditor` (`BCIN`, Defect, release 26.12).
   Grid may need another project or component; the owner sets it in the profile later.
3. **Platform version order:** versions compare numerically by dotted parts
   (`11.6.1200.0167` > `11.6.1200.0162`). A parent with an empty version never forms a round.
4. **Deadline:** `schedule.roundDeadline` defaults to `16:00` in the profile time zone (Asia/Shanghai).
   Before it, a scheduled fire skips a pending round. After it, the fire reviews the finished jobs.
5. **`harness_version`** is the skill's `version:` from its SKILL.md frontmatter. automation-review
   gets `version: 2.0.0` in this change.
6. **`human_intervention_minutes`** is what a person reports (`outcome add --minutes`, `approve
   --minutes`), else `0`. No skill guesses it.
7. A job that appears in two pipeline views is reviewed in each. The scorecard's overall numbers
   count a case once (`caseKey` plus build).

## Design

### D1. Pipeline profiles

- `profiles/<pipeline>.json`, one per pipeline, each with one `jenkins-view` source.
  `profile.pipeline` equals `profile.id`, and `title` is the view name.
- The new key `history.legacyProfiles: [{ id: "afternoon", sources: ["CustomAppWebTest"] }]` lets
  history, duplicates, clearance and open calls read the retired profile's runs. It keeps only cases
  whose `source` is this pipeline's view. Nothing is moved or rewritten.
- `run.json`, `review-summary.json` (`pipeline`, and `view` on every case), the receipts' `pipeline`
  field, the trace records and the publish name (`areview-<pipeline>-<reviewDate>.html`) all carry
  the pipeline.
- `schedule.model` is `claude-sonnet-5-5` in all five profiles. Each pipeline has its own
  `schedule.at` (earliest fire) and `roundDeadline`. `scheduled/grok-bot.md` lists five tasks.

### D2. Round selection by build number and platform version

Owner, 2026-11-26: the build number means each multijob's `MSTR_PLATFORM_VERSION`. The skill filters
by the multijobs' Jenkins build ids, reads their parameters to get the platform version, shows that
version in the scorecard and lets a user query by it. The multijobs themselves are not analyzed.

The live check on 2026-11-26 found `MSTR_PLATFORM_VERSION=11.6.1200.0167` on every current parent:
ReportEditor #922, Subscription #894, AGGrid #252, NormalGrid #410, CompoundGrid #421, CustomApp #891
and LibraryHome #77, #79 and #80. The two-day-old `Dashboard_MultiJob_Perbuild#68` has it empty.

- **Snapshot:** the `skills/jenkins` `view-snapshot` tree gains `inQueue` and
  `lastBuild[...,actions[causes[upstreamProject,upstreamBuild]]]`.
- **Parent builds:** each child job's parent build is the **first** upstream cause of its
  `lastBuild`. A rebuild started by hand keeps its round's cause first. The distinct parent projects
  are the pipeline's multijobs. For each multijob, one `status` call on its **largest build number**
  gives `{ number, building, timestamp, platformVersion }`.
- **Reading the version:** the Jenkins I/O returns `MSTR_PLATFORM_VERSION` as data. The only other
  parameter values it keeps are the credential ones (D7), and it hands those straight to the
  credential store. It drops every other parameter. A test asserts that no credential value reaches
  the run folder, a metrics file, a log or stdout.
- **The round:** a pure `round.mjs` takes the snapshot, the parent builds and an optional requested
  version, and returns
  `{ roundId, platformVersion, parents: [{ project, build, building, startedAt, platformVersion }], jobs: [{ job, build, state }], stragglers, pending }`.
  - **platformVersion** is the newest of the parents' versions, compared numerically by dotted
    parts, unless `--platform-version <v>` names another one.
  - **Round parents** are the multijob builds whose version equals that version.
  - **Stragglers** are parent builds with another or an empty version (e.g. Dashboard#68). Their
    child jobs are listed and not reviewed.
  - **Child builds:** a child's review build is its `lastBuild` when that build's parent is a round
    parent. Otherwise it is the newest of its last 10 builds whose upstream cause is a round parent,
    taken from `builds[number,result,building,actions[causes[...]]]{0,10}` (used for an older
    requested version).
  - **Excluded:** children with no matching build, jobs with no upstream cause (started by hand or by
    a timer, e.g. `E2E-Tanzu-*`), disabled jobs and never-built jobs.
  - `roundId` is `<pipeline>@<platformVersion>`, for example `grid@11.6.1200.0167`.
  - **Which jobs are multijobs:** a view job is a multijob when it is the first upstream cause of
    any job in the snapshot. A job whose name matches `/multi_?job/i` is one too, and so is a job the
    existing console rule `R-NA-MULTIJOB` flags. Only the first cause counts, so a job that shows
    up as the later cause of its own hand rebuild (`AGGrid_FitTo#392`) is not a multijob.
  - **The round build of each parent project** is that project's `lastBuild` when its version is the
    round version. Otherwise it is the newest of its last 10 builds with that version. Parents can
    nest (`upgrade_grid_auto_mcp_daily#196` → `AGGrid_MultiJob_Perbuild#252` → children), and only
    a child's direct parent matters.
  - **`pending`** (clarified 2026-11-26 from the live fixtures) is true when any of these holds:
    - a round child is building or `inQueue`;
    - a round child is **awaiting**: its parent project's round build is building, and the child's
      `lastBuild` still belongs to an older build of that project, so it has not started yet.

    A parent that is still building does not by itself make the round pending. A root job such as
    `TanzuEnvPrepare#2903` stays building while unrelated downstream jobs run. A child of a
    finished round parent whose last build points at an older parent build is a straggler.
  - **An unreachable parent** (a 404, e.g. the misspelled `LibraryWeb_Cutomapp_Multijob`) makes its
    children stragglers, with the reason `unknown-parent`.
- **Multijobs are not analyzed.** A parent build is never a case: no console fetch, no extraction,
  no judge, no count in coverage or fallback. It appears only as round metadata (build, version,
  state, start). New runs no longer produce `R-NA-MULTIJOB` rows. The rule stays only for
  reading legacy runs.
- **The build filter against history:** a run reviews only the round's child builds that no earlier
  run of the pipeline reviewed. `run.json.round` holds `{ roundId, platformVersion, parents,
  reviewed: [{ job, build }] }`.
  - A later fire on the same round reviews the builds that have finished since, into `<date>-n`.
    Nothing new is a no-op (`ROUND_ALREADY_REVIEWED`).
  - A multijob re-run on the same version, a higher parent build with the same version, is the same
    round. Its new child builds are reviewed, and each case's metrics record gains a `re-run` attempt.
- **Pending handling:**
  - A scheduled fire before the deadline: `schedule due` returns `round-pending` and nothing runs. The
    next hourly fire looks again.
  - A scheduled fire after the deadline, or a manual `run`: the finished jobs are reviewed. The report
    and summary list `pending: [{ job, build, startedAt }]`, and a later fire picks those jobs up.
- **Visible everywhere:** the platform version is shown on every run and in the report header, the
  summary JSON, `status` and the run list (`list`). `run --platform-version <v>`, `--allow-pending`
  and `status --platform-version <v>` are for manual use.
- **History is unchanged:** R-DUP over 7 days, clearance, open calls over 30 days and the hand check of
  earlier calls all stay. They read this pipeline's runs plus its `legacyProfiles` slice. The
  duplicate and clearance records also carry the earlier call's platform version.

### D3. `qa-task-metrics/v1` contract (`lib/task-metrics/`)

One JSON file per task, written by the skill that did the task:
`<runDir>/metrics/<task_id>.json` (task ids are slugged).

```json
{
  "schema": "qa-task-metrics/v1",
  "skill": "automation-review",
  "task_id": "wdio-jenkins:AGGrid_Format:TC88963_1",
  "run_id": "grid:2026-11-26",
  "task_type": "failure_triage",
  "model": "claude-sonnet-5-5",
  "harness_version": "2.0.0",
  "product_area": "grid",
  "build_id": "11.6.1200.0167",
  "platform_version": "11.6.1200.0167",
  "agent_verdict": "IMAGE",
  "reference_verdict": null,
  "evidence": ["cases/….json", "judgment/….json"],
  "round_id": "grid@11.6.1200.0167",
  "attempt": 2,
  "attempts": [
    { "n": 1, "kind": "judge", "started_at": "2026-11-26T12:31:00+08:00", "ended_at": "2026-11-26T12:33:10+08:00", "outcome": "invalid-output", "model": "claude-sonnet-5-5", "elapsed_seconds": 130, "llm_cost_usd": 0.31 },
    { "n": 2, "kind": "judge-repair", "started_at": "2026-11-26T12:35:00+08:00", "ended_at": "2026-11-26T12:36:50+08:00", "outcome": "IMAGE", "model": "claude-sonnet-5-5", "elapsed_seconds": 110, "llm_cost_usd": 0.51 }
  ],
  "human_intervention_minutes": 0,
  "elapsed_seconds": 240,
  "llm_cost_usd": 0.82,
  "llm_cost_source": "transcript",
  "evaluation": { "outcome_correct": null, "evidence_sufficient": null, "failure_category": null },
  "context": { "pipeline": "grid", "view": "Grid", "job": "AGGrid_Format", "build": 400, "tc_id": "TC88963_1", "parent_build": "AGGrid_MultiJob_Perbuild#252" },
  "recorded_at": "2026-11-26T12:40:00+08:00"
}
```

- **`build_id` and `platform_version`:** automation-review sets both to the round's
  `MSTR_PLATFORM_VERSION`. A skill whose product build is not a platform version sets only `build_id`.
- **Required fields:** all fields of the owner's example, plus `schema`, `skill`, `recorded_at`, `platform_version`,
  `round_id`, `attempt` and `attempts`. The owner asked on 2026-11-26 to "track the attempt round".
- **Attempt round:**
  - `round_id` is the round the task belongs to. For automation-review it is the Jenkins pipeline
    round of D2. A skill without rounds uses its `run_id`.
  - `attempt` is the 1-based number of the attempt that produced the current verdict. It always
    equals `attempts.length`.
  - `attempts[]` holds one entry per try, oldest first. Each entry has `n`, `kind`, `started_at`,
    `ended_at`, `outcome`, `model`, `elapsed_seconds` and `llm_cost_usd`. `kind` is defined by the
    skill, for example `judge`, `judge-repair`, `hand`, `hand-retry`, `fix`, `re-review`, `re-run` or
    `verify`. `llm_cost_usd` is null only when the record's `llm_cost_source` is `unavailable`.
  - The top-level `elapsed_seconds` and `llm_cost_usd` are the sums over `attempts`, and the
    validator enforces this. Both the cost of each attempt and the total cost of retries are visible.
  - A new attempt is appended, and earlier entries never change.
  - When the same TC fails again in a **later round**, that is a new task record with a new
    `round_id`, not an attempt. When a later fire (`<date>-n`) reviews the same round's TC again, it
    appends a `re-review` attempt to that round's record.
- **Fields that may be null:** `reference_verdict`, the three `evaluation` fields (while unsettled),
  `llm_cost_usd` (only with `llm_cost_source: "unavailable"`), `build_id` and `platform_version`
  (null for a skill with no product build).
- **Fields with fixed formats:** `llm_cost_source` is `transcript`, `reported` or `unavailable`.
  `evidence` holds paths relative to the run folder that exist when the file is written. `context`
  is an optional flat object of strings and numbers.
- The validator rejects unknown top-level keys, a negative number, a path outside the run folder and
  any secret (the `redact` patterns from `lib/qa-review`).
- **API:** `validateTaskMetrics(record) → errors[]` (pure), `taskMetricsPath(runDir, taskId)` (pure),
  and `writeTaskMetrics(runDir, record)`, an I/O boundary that validates and writes atomically. A
  rewrite replaces the file and keeps the previous one in `metrics/versions/`.
- **Costing helper:** `lib/task-metrics/cost.mjs` moves the pure transcript costing from the
  scorecard's `runCostCore` into lib. It uses `lib/run-trace/metrics/rateAuthority.mjs` prices and
  `lib/run-trace/usage/sessionFiles.mjs`. It returns the cost per session and per subagent, so a
  skill can attribute cost to its agents. The scorecard keeps using it for skills that have not
  adopted the contract.
- **Adoption guard:** `lib/tests/taskMetricsAdoption.test.mjs` holds the list of adopted skills. For
  each one it checks that the SKILL.md has `version:` and a "Metrics" section naming the contract,
  and that the skill's self-test writes at least one valid record. A skill drops off the list only
  with an owner note in the test.
- **AGENTS.md** gains a "Task metrics contract" rule. A skill that does tasks writes
  `qa-task-metrics/v1` records in its own end step. New skills adopt it from the start, and
  consumers read the records, never session logs, for adopted skills.

### D4. automation-review writes its metrics

- **Tasks:**
  - `failure_triage`, one per reviewed case. `agent_verdict` is the first call's class.
  - `review_run`, one per run. `agent_verdict` is `null`, and `context` holds the round, its jobs
    with their results (passed, failed or pending) and the counts.
  - `script_fix`, one per fix. `agent_verdict` is `draft-pr`, `proposal-only` or `failed`.
- **Cost attribution** comes from the run's own transcripts, found through its receipts in the end
  step (handoff, hand checks, Codex filing, and fix endings):
  - A judge subagent's cost is split evenly over the cases in its cluster. The subagent is matched
    by the `output_file` named in its task. Each judge dispatch is one attempt (`judge`, then
    `judge-repair`), and a judge-less rule decision is attempt 1 with kind `rule` and cost 0.
  - A hand subagent's cost goes to its case and is added at `hand-resume` as a `hand` attempt. Its
    re-dispatch is a `hand-retry` attempt.
  - The orchestrator, synth and any unmatched cost go to the `review_run` record.
  - Each record holds only its own share. The sum of a run's records is the run's total cost, and
    no cost is counted twice.
  - Codex uses cumulative token-count deltas and measured task spans from its local rollouts.
    The skill prices known models using the shared rate table. An unknown price leaves measured
    usage intact and records `llm_cost_source: "unavailable"`.
  - When one Codex thread drives overlapping review runs, the latest open receipt owns the shared
    coordinator interval. Concrete child artifact paths establish run ownership when available.
    Unmatched child usage goes to the recorded run overhead. The scorecard reads the resulting
    steps and attempts under the primary checkout's `output/automation-review/`.
- **Elapsed time:** `review_run` carries the run's wall time from start to `handed-off`, plus the
  hand stage's wall time. A case carries its agents' active time. The run record is the one totals
  use.
- **Reference and evaluation** are rewritten whenever a settling event lands in the skill:
  - The events are a hand verdict, `outcome add`, `jira-linked`, `fix-opened` and a clearance.
  - The settle order is the same as the scorecard catalog's (`areview.prod-precision` and the others).
  - `evidence_sufficient` is `fieldsComplete` or a conclusive hand verdict.
  - `failure_category` is the decision's class or rule.
  - The writer refuses to change the verdict fields of a call with no settling event.
- **Backfill:** `run.sh metrics backfill [--pipeline <id>] [--since YYYY-MM-DD]` writes records for
  existing runs, legacy `afternoon` runs included. It uses the same attribution from transcripts that
  still exist, and `unavailable` otherwise. It never changes anything else in a run.

### D5. defect-verify writes its metrics

- Its `end` step writes one `defect_verification` record per verified key. It reuses its own
  `lib/cost/sessionLogs.mjs` reading, moved to the shared helper.
- The record holds `agent_verdict` (FIXED, NOT_FIXED or its own set), `reference_verdict: null`, its
  evidence, its elapsed time and its cost.
- Each verify run of the same key in the same round is an attempt.
- The scorecard's Jira settle for `rtt-verify` is unchanged. It reads the record for cost and
  elapsed time.

### D6. Scorecard reads metrics, by pipeline

- **New `taskmetrics` collect source:** it reads `output/**/metrics/*.json` under the main root,
  validates each file with `validateTaskMetrics` (an invalid file is a warning plus a receipt entry,
  never a row) and writes `task-metric` rows keyed `skill:run_id:task_id`. `view` and `job` come from
  `context`, `model` from `model`, and `facts.pipeline` from `product_area`.
- **Usage reader:** stamps of adopted skills (automation-review stages, defect-verify) are no longer
  priced from transcripts. The cost and cost-per-success metrics of those functions read
  `task-metric` rows only.
- **Platform version in the scorecard:**
  - Every `task-metric` row carries `facts.platformVersion`, and legacy areview rows take the case's
    `server.libraryVersion`.
  - `platform-version` is a new dimension (`status --breakdown platform-version`) and a new filter
    (`status --platform-version <v>`, the `/api` filter key `platformVersion`, and a UI input that
    takes a typed version or a choice from the known versions).
  - Every automation-review table shows the version: the run rows, the evidence panel and the TC
    frequency table's "last failed on". Filtering by version narrows every metric, cost included,
    to the rounds of that version.
- **Attempts in the scorecard:** a new `attempt` dimension (`first` or `retry`) and an attempts
  column (mean attempts per task, and the share of cost spent on retries), per pipeline.
- **`pipeline` dimension:** it becomes the real pipeline id, read from `facts.pipeline`, else mapped
  from `view` for legacy rows. `familyOfRef` and its ReportEditor-or-Afternoon split are removed.
- **Every automation-review metric gets the breakdown:** the `areview.*`, `areviewhand.*` and
  `fix.*` metrics on areview rows, cost, cost per success, elapsed time and human minutes. Each
  shows an **All pipelines** value plus one value per pipeline, in `status --breakdown pipeline`, in
  `/api` and in the UI (a pipeline column group in the automation-review panels and the cost panel).
- **New `areview.tc-fail-frequency` view (catalog entry plus a UI table):**
  - It shows, per pipeline and TC: failed rounds, rounds in which the TC's job ran (from the
    `review_run` round jobs), the rate, the last failure, the last class, the current failure
    streak and the linked Jira.
  - It is sorted by failed rounds and filterable by pipeline and by date.
  - It counts a TC once per round.
- `METRICS-CATALOG.md` is updated in the same change as the code: the new source, the pipeline
  dimension rules, the TC frequency view, and the cost source for adopted skills.

### D7. Credentials saved to `.env` for the hand check and fixes

Owner, 2026-11-26: save the passwords to `.env` so the hand repro and the automation fixes can use them.

- **Where:** the primary checkout's `.env` (`resolveMainRepoRoot`; `QA_SKILLS_MAIN_ROOT` overrides).
  `.env` is already gitignored. The store writes only inside a managed block, delimited by
  `# >>> automation-review credentials (managed) >>>` and `# <<< automation-review credentials <<<`.
  It never touches a line outside the block. The write is atomic (temp file plus rename), keeps
  mode 0600, and holds a lock so parallel runs don't interleave.
- **Keys:** one password per Library host and user, shared by every pipeline that uses them:
  `AREVIEW_CRED_<HOST>_<USER>_PASS`. `<HOST>` and `<USER>` are upper-cased, and every character
  outside `A-Z0-9` becomes `_`. A non-secret index, `output/automation-review/registry/credentials.json`,
  holds `{ key, host, user, role, source: "<job>#<build>", updatedAt }` per key and no value.
  `role` is `ci` for `params.credentials` and `webserver` for `webServerPassword`.
- **When it writes:** `run` saves the credential values it reads from the round's child builds
  (console `--params.credentials.*` and the `webServerUser` / `webServerPassword` parameters). It
  also saves any password the case resolver finds in a spec. A changed value (a rotated password)
  replaces the old one and updates `updatedAt`. An unchanged value writes nothing. A value the
  owner put in the block by hand is kept unless a newer build shows a different one.
- **Who reads it:** only these I/O boundaries. Agents never read `.env`, and the existing deny rules
  stay.
  - `hand-login.sh` and `hand-setup.sh` take a key name, for example
    `env:AREVIEW_CRED_<HOST>_<USER>_PASS`, in place of a password. `hand/secrets/` no longer holds
    password values, only key names. The current copy-until-`hand-resume` behaviour stays only as
    the fallback for a key the store does not have.
  - The hand check of an earlier call works after its run's secrets are gone, because the key
    outlives the run.
  - The qa-wdio-fix-jobs local run (`localRun.mjs`) passes `--params.credentials.password=` from the
    case's key in place of the empty value. The value goes to the child process argv only. It is
    never logged; the run log redacts it.
  - `file` adds the `Login:` line from the key when the case has none.
- **Never:** a value in the index, the run folder, a metrics file, the report, a packet, stdout or
  a Jira text outside the existing `Login:` line. No key is created outside the managed block, and
  nothing is written to `.env.example` except a commented placeholder line describing the block.
- **Command:** `run.sh credentials list` prints the index (keys, hosts, users, sources, dates; no
  values). `run.sh credentials forget --key <K>` removes one key. Both are owner-run.

## Commands (new or changed)

```bash
bash skills/automation-review/scripts/run.sh run --profile customapp|grid|libraryhome|reporteditor|subscription [--platform-version <v>] [--allow-pending] [--date …] [--dry-run] [--no-judge]
bash skills/automation-review/scripts/run.sh status --profile <id>            # + latest round, pending jobs, reviewed builds
bash skills/automation-review/scripts/run.sh metrics backfill [--pipeline <id>] [--since YYYY-MM-DD]
bash skills/automation-review/scripts/run.sh outcome add … [--minutes N]
bash skills/automation-review/scripts/run.sh credentials list | credentials forget --key <K>   # owner; values never printed
bash skills/harness-scorecard/scripts/run.sh collect --sources taskmetrics,…
bash skills/harness-scorecard/scripts/run.sh status --metric areview.tc-fail-frequency --breakdown pipeline
```

## Testing strategy

- **Unit tests:** `round.mjs` on the captured snapshots of the five views, saved as fixtures with
  secrets removed. They cover stragglers, rebuilds started by hand, an overdue parent, multiple
  parents, a parent outside the view, pending jobs and the age cut. Other unit tests cover the
  validator (every rule has a failing example), the cost attribution, the dimension mapping and the
  TC frequency.
- **I/O tests:** the metrics writer (temp dir, atomic write, versions) and the scorecard reader (a
  temp main root).
- **Self-tests:** the automation-review `--self-test` gains a Grid console fixture and asserts the
  metrics files. The defect-verify self-test asserts its record.
- **Subprocess smoke tests:** `run.sh metrics backfill` and `status --metric areview.tc-fail-frequency`.
- **Live check (read-only):** `run --profile grid --dry-run --no-judge` against Jenkins shows the
  round, the stragglers and the pending jobs, and extracts cases. The scorecard's `serve` page is
  checked with Playwright at desktop and mobile sizes, with the evidence in `output/playwright/`.

## Boundaries

- **Always:** keep Jenkins read-only, keep secrets out of every metrics file, and keep history readable
  across the profile split.
- **Ask first:** moving or deleting the `afternoon` run folders, and changing the fix agent's model.
- **Never:** save or print a build parameter other than `MSTR_PLATFORM_VERSION` and the credential
  values D7 routes to `.env`; write a credential value anywhere but the `.env` managed block; derive cost for an adopted skill from session logs in the scorecard, save build
  parameters, or wait inside a manual run.

## Out of scope

- Adopting the contract in other skills (one issue each, proposed after this change).
- Changing the judge, hand or rule pack logic, beyond the extractor ignoring Grid's extra lines.
- Moving the stored `afternoon` folders.

## Success criteria

1. Five pipeline profiles pass profile validation. Each run shows its round's platform version, and
   no multijob build becomes a case. `run --profile grid --dry-run --no-judge` reviews
   the latest Grid round live and lists its stragglers and pending jobs.
2. A second fire on an already-reviewed round is `ROUND_ALREADY_REVIEWED`, or reviews only the newly
   finished builds.
3. A scheduled fire before the deadline on a pending round skips with `round-pending`.
4. Every adopted skill's run writes valid `qa-task-metrics/v1` files, with `round_id` and
   `attempts[]` whose sums match the totals (a judge repair or hand retry shows as attempt 2). The guard test fails when one
   stops doing so.
5. The scorecard's automation-review and defect-verify cost equals the sum of their metrics files,
   and no session log is read for them.
6. Every automation-review metric shows All pipelines plus five pipeline values. Legacy `afternoon`
   rows land in their pipelines by view.
7. Filtering the scorecard by platform version (typed or chosen) narrows every metric and the cost.
   The TC fail-frequency table lists failed rounds and the rate per TC per pipeline.
8. History, R-DUP, clearance and the hand check of earlier calls still find calls from `afternoon`
   runs for the three split pipelines.
9. After a run, the hand check and a fix local run log in with the `.env` key of the case's user. No
   credential value appears in the run folder, the metrics, the logs or stdout (a grep test over a
   self-test run).
10. `npm test` is green, and the definition of done is met (`~/.agents/references/definition-of-done.md`).
