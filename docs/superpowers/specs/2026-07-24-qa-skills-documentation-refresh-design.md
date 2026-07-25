# QA Planning and Browser Testing Documentation Refresh

**Date:** 2026-07-24
**Status:** Approved design
**Audience:** QA engineers, skill maintainers, and first-time operators
**Scope:** Documentation, diagrams, benchmark assessment, and evidence-based recommendations for `qa-plan-orchestrator`, `qa-plan-gap-miner`, and `qa-browser-test`

## 1. Problem

The three skills form one lifecycle, but their documentation currently reads as three
separate systems:

1. `qa-plan-orchestrator` builds or refines the source QA plan.
2. `qa-plan-gap-miner` compares plans or mines reusable knowledge from escaped defects.
3. `qa-browser-test` turns the plan into an approved, provisioned, resumable browser run.

Recent changes introduced coverage spines, exhaustive generation and compression,
capability acquisition, v3 execution contracts, sharded progress, component readiness,
batch orchestration, lane authentication, replay benchmarks, and learning-loop feedback.
The existing diagrams do not explain all of these changes, and `qa-plan-gap-miner` has no
`docs/` diagram at all.

The benchmark material is also fragmented across suite-local READMEs. A rookie cannot
reliably distinguish a current green result from a known red baseline, a stale fixture, a
mechanically green suite awaiting human approval, or an incomplete live acceptance gate.

Finally, the interrupted BCIN-8194 browser run needs a recovery recommendation that does
not inflate its source scenarios.

## 2. Goals

The documentation refresh must let a first-time operator answer these questions without
reading implementation modules:

- What does each skill own?
- When should the three skills be used together?
- What artifact crosses each skill boundary?
- When should a plan be refined, compared, mined, resumed, or regenerated?
- Which state is immutable, and which state may be rewritten?
- How do the browser-test v2 and v3 execution contracts differ?
- How do object components, batches, lanes, attempts, and commits work?
- What does each orchestrator benchmark measure?
- What is the latest observed benchmark result, how fresh is it, and what remains?
- How should BCIN-8194 resume without adding scenarios?
- Which latent defects or documentation inconsistencies were found during the review?
- What changed during 2026-07-10 through 2026-07-24, and what should improve next?

## 3. Non-goals

- Do not change production runtime behavior in this documentation pass.
- Do not edit benchmark thresholds or baselines to make a failing suite green.
- Do not rewrite human benchmark judgments or sign approvals on behalf of their authority.
- Do not execute live browser tests, mutate BCIN-8194 output, or provision test objects.
- Do not regenerate or expand the BCIN-8194 source QA plan unless the analysis finds that
  its scope or frozen execution identity is wrong.
- Do not add GitHub Actions.
- Do not expose credentials, webhook URLs, raw private evidence, or secrets in docs.

Runtime defects found by the review must be reported with evidence and a suggested owner or
next action. They may be fixed later under a separate TDD implementation.

## 4. Documentation Architecture

The selected structure is layered documentation with progressive disclosure.

### 4.1 Canonical entry point

Create:

`docs/qa-plan-testing-lifecycle.md`

This is the repo-level **START HERE** document and the canonical source for shared
terminology. It must include:

- a one-page mental model of the three-skill lifecycle;
- a decision table for create, refine, compare, mine, resume, and regenerate;
- exact skill ownership and handoff artifacts;
- a rookie happy path with commands;
- a recovery path with commands and checkpoints;
- links to every overview diagram, zoom-in diagram, benchmark manual, and the recent-change
  HTML report;
- a “do not confuse these artifacts” section covering source plan, execution contract,
  progress projection, object manifest, result evidence, and learned knowledge;
- a caveat that gap-mined knowledge is drafted by automation but published only by a human
  reviewer.

Add a prominent link to this entry point from each of the three `SKILL.md` files.

### 4.2 Per-skill overview diagrams

Update or create one overview in each skill:

- Update `skills/qa-plan-orchestrator/docs/qa-plan-orchestrator-workflow.html`.
- Create `skills/qa-plan-gap-miner/docs/workflow-diagram.html`.
- Update `skills/qa-browser-test/docs/workflow-diagram.html`.

The overviews use a hybrid onboarding profile: concrete phase/module names and key
artifacts, without listing every implementation file. The dominant flow is top-to-bottom.
Solid arrows show runtime flow; dashed arrows show feedback, ownership, or optional paths;
red paths are reserved for halt, stale, blocked, or failed states. Every multi-edge diagram
has a legend outside its boundary boxes.

Each overview must state:

- intended audience;
- inputs and outputs;
- main phases;
- human gates;
- resume boundary;
- immutable artifacts;
- downstream consumers;
- evidence-as-of date.

### 4.3 Critical zoom-in diagrams

Create one independently understandable technical zoom-in per skill:

1. `skills/qa-plan-orchestrator/docs/coverage-to-final-plan.html`
   - evidence acquisition and capability routing;
   - coverage spine and operator overrides;
   - exhaustive Phase 4a/4b generation;
   - compression and duplicate/priority gates;
   - cross-functional audit, review/refactor, spine preservation, and finalization;
   - v3 execution sidecar production.

2. `skills/qa-plan-gap-miner/docs/learning-loop.html`
   - plan-vs-plan and plan-vs-defects mode split;
   - phase 0 validation, phase 1 manifest dispatch, phase 2 deterministic transform;
   - gap verdicts, boundary-class proposals, draft XF articles, reviewer dispositions,
     publication boundary, and future-plan reuse;
   - explicit halt/refusal paths for malformed or missing subagent output.

3. `skills/qa-browser-test/docs/execution-and-recovery.html`
   - source plan versus frozen v2/v3 execution identity;
   - v2 progress shards and v3 direct unit projection;
   - eligibility, dependency/fixture blocking, object component readiness;
   - `prep-batch`, lane auth, `dispatch-batch`, `commit-batch`;
   - attempt scratch isolation, typed commit outcomes, retry, result reconciliation,
     feedback, and final report;
   - recovery decision tree for stale approval, migrated artifacts, missing results,
     blocked fixtures, and manifest drift.

All diagram files are self-contained dark HTML pages with inline SVG and the architecture
diagram export toolbar. They must work from `file://` for viewing; export controls may rely
on their pinned CDN scripts as allowed by the architecture-diagram template.

## 5. Benchmark Operator Manual

Create:

`skills/qa-plan-orchestrator/docs/BENCHMARKS.md`

Create a companion map:

`skills/qa-plan-orchestrator/docs/benchmark-map.html`

### 5.1 Suites in scope

The manual must inventory every current orchestrator benchmark directory:

- `capability-acquisition`
- `capability-article`
- `defect-recall`
- `execution-contract-shadow`
- `feature-decision`
- `phase2_5-integration`
- `qa-plan-v2`
- `sibling-retrieval`

If a suite lacks its own README, the manual must say so rather than imply that local
documentation exists.

### 5.2 Required fields per suite

Every suite entry must record:

- the question it answers;
- the production modules/contracts it exercises;
- whether it is deterministic, LLM-backed, networked, live, or human-adjudicated;
- prerequisites and environment variables;
- exact run command;
- expected duration when documented or directly measured;
- exit-code semantics;
- report location and whether reports are gitignored;
- fixture, digest, baseline, contamination, or replay freshness model;
- latest observed result from this review;
- observation timestamp, working-tree commit, and command;
- current status using the vocabulary below;
- caveats and exact next action.

Every observed result must use this evidence-record schema:

| Field | Requirement |
|---|---|
| `command` | Exact command, including material environment switches but excluding secrets |
| `prerequisite_check` | Exact check and result performed before the benchmark command |
| `started_at` / `finished_at` | ISO-8601 timestamps with offset, or `not_run` when a prerequisite prevented execution |
| `timezone` | `Asia/Shanghai` for this review |
| `exit_code` | Actual process exit code; `not_run` when blocked before execution; `not_applicable` when no runner exists |
| `revision` | `git rev-parse HEAD` |
| `worktree_state` | `clean` or `dirty`, plus SHA-256 of the exact `git status --porcelain=v1` text |
| `input_tree_sha256` | SHA-256 of a canonical, path-sorted manifest containing each relevant input path and its file SHA-256, including relevant untracked files |
| `report_path` | Real report path, `none (console-only)`, or `not_run` |
| `report_sha256` | SHA-256 when a report exists; otherwise `not_applicable` or `not_run` |
| `freshness_check` | Command/result of the suite’s explicit freshness gate, or the no-gate rule below |
| `status` | One status from Section 5.3 |
| `blocker_or_next_action` | Required unless status is `GREEN · current` |

For a suite with an explicit freshness/digest/baseline gate, that gate decides freshness.
For a suite with no explicit freshness gate, a result is current only for the exact recorded
revision and worktree state from which it ran; the manual must not generalize it to another
revision. “Relevant changes” means changes to the runner, its statically imported production
modules, its fixtures/cases, or its baseline/replay/digest inputs. A report is “durable” when
it exists after the command returns and its path and SHA-256 are recorded. A console-only
suite may still be current when the manual records the full evidence schema and an exact
summary, but it must say that no durable suite report exists. The canonical input manifest
must hash file contents, not merely Git path/status metadata, so two dirty worktrees with
different edits cannot share an evidence identity.

Example executed-suite record:

```yaml
command: npm run eval:feature-decision
prerequisite_check: node and committed corpus readable — pass
started_at: 2026-07-24T13:00:00+08:00
finished_at: 2026-07-24T13:00:01+08:00
timezone: Asia/Shanghai
exit_code: 0
revision: <40-hex commit>
worktree_state: dirty; status_sha256=<sha256>
input_tree_sha256: <sha256>
report_path: skills/qa-plan-orchestrator/benchmarks/feature-decision/reports/report.json
report_sha256: <sha256>
freshness_check: committed-shard digest gate — pass
status: GREEN · current
blocker_or_next_action: not_applicable
```

Example externally blocked record:

```yaml
command: SUBAGENT_RUNTIME=claude npm run eval
prerequisite_check: Claude runtime credentials/session — unavailable
started_at: not_run
finished_at: not_run
timezone: Asia/Shanghai
exit_code: not_run
revision: <40-hex commit>
worktree_state: dirty; status_sha256=<sha256>
input_tree_sha256: <sha256>
report_path: not_run
report_sha256: not_run
freshness_check: npm run check:fixtures — pass
status: BLOCKED
blocker_or_next_action: establish the Claude runtime session, then run the exact command
```

### 5.3 Status vocabulary

- **GREEN · current:** executed during this review; the runner passed and applicable
  freshness/integrity gates passed for the recorded revision/worktree.
- **GREEN · approval pending:** the benchmark’s full executable scope completed and passed,
  but a separate milestone/policy sign-off is awaiting a named human authority. A policy
  sign-off does not require rerunning the benchmark command.
- **RED · known:** the current run reproduced a documented quality failure protected by an
  unchanged baseline or milestone record.
- **RED · unexpected:** the current run failed outside an already documented red gate, or a
  previously passing gate regressed.
- **STALE:** the explicit freshness gate failed, relevant inputs changed after the last run,
  or only an older-revision result is available.
- **BLOCKED:** a named external prerequisite such as credentials, network access, a live
  environment, or a required adjudication input prevented the benchmark command or one of
  its evidence-producing steps from completing. A merely outstanding policy signature
  after all executable evidence passed is `GREEN · approval pending`, not `BLOCKED`.
- **UNKNOWN:** execution was attempted but its result cannot be classified reliably because
  evidence/reporting is malformed, missing, or internally contradictory.
- **INCOMPLETE:** the benchmark itself lacks a required runner, fixture, calibration,
  implementation, or operator documentation.

Status precedence is: `INCOMPLETE` → `STALE` → `BLOCKED` → `UNKNOWN` →
`RED · unexpected` → `RED · known` → `GREEN · approval pending` → `GREEN · current`.
Use the first applicable state. `STALE` takes precedence over an old green/red result; the
old result may be quoted only as historical context.

The manual must never collapse these statuses into a single “pass/fail” column.

### 5.4 Benchmark map contract

`skills/qa-plan-orchestrator/docs/benchmark-map.html` is the visual companion for a rookie
or maintainer deciding which benchmark to run. It must:

- arrange suites from deterministic offline → frozen replay → LLM-backed → live/human;
- show each suite exactly once with its purpose, current status, runtime dependency class,
  and primary command;
- use the Section 5.3 status labels verbatim and include a legend;
- show prerequisite arrows and evidence/approval boundaries, not imply that an offline
  green substitutes for a live or human gate;
- link to `BENCHMARKS.md` and to each suite-local README that actually exists;
- label a missing suite README explicitly rather than linking to a nonexistent file;
- carry the same evidence-as-of revision/time as `BENCHMARKS.md`.

Independent validation: an HTML parser must succeed, the suite-node set must equal the eight
directories in Section 5.1, every real link must resolve, every node must contain one valid
status label, and visual checks in Section 9.3 must pass.

### 5.5 Initial evidence to verify

Repository documents currently claim:

- execution-contract shadow is green at 40/40 gates;
- defect-recall has twelve frozen replay snapshots and green known-feature gates, but
  sealed BCED-4819 adjudication and named authority approvals remain;
- capability-article is intentionally red on 2 of 8 gates, both currently measuring 18;
- phase 2.5 integration defines 21 deterministic scenarios;
- sibling retrieval’s network snapshot refresh command is a documented placeholder;
- qa-plan-v2 uses live LLM agents for phases 3–7 and has a fixture staleness gate, but its
  canonical phase-pack/threshold calibration is not complete.

These are hypotheses until their commands and current files are checked. The implemented
manual must report observed results, not copy claims uncritically. Quoting that sibling
retrieval contains a documented placeholder is an evidence-backed `INCOMPLETE` finding;
the prohibition on placeholders applies to unfinished authoring in the new documents, not
to accurately quoting an existing incomplete implementation.

## 6. BCIN-8194 Recovery Recommendation

The source run is:

`/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCIN-8194`

The analysis must remain read-only.

### 6.1 Observed invariants

Preliminary evidence captured on 2026-07-24 in `Asia/Shanghai` shows:

- coverage contract version: 2;
- source scenarios: 107;
- execution units: 305 total;
- browser units: 283;
- unsupported units: 22;
- checks: 147;
- progress shards: 9;
- pending browser units: 283;
- result files: 0;
- attempt files: 0;
- setup placeholders: 283;
- browser units with no tagged checks: 214;
- the run is at plan/review/approval repair, not partial browser execution.

Before implementation, recapture these observations using an evidence record containing:

- current review-worktree revision and dirty state;
- `stat` timestamps for `task.json`, `coverage_execution_manifest.json`,
  `test_progress/manifest.json`, the nine shards,
  `/Users/xuyin/Documents/Repository/qa-skills/output/qa-browser-test/BCIN-8194/context/qa_plan_input.md`,
  `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-8194/qa_plan_final.md`,
  and the approval manifest;
- SHA-256 for `coverage_execution_manifest.json`, `context/qa_plan_input.md`,
  `/Users/xuyin/Documents/Repository/qa-skills/output/qa-plan-orchestrator/BCIN-8194/qa_plan_final.md`,
  `task.json`, and `spawn_manifest_user_approval.json`;
- exact `jq`, `rg`, and `find` commands used to derive counts;
- the manifest’s ordered source-scenario IDs, execution-unit IDs, check IDs, dependency
  edges, fixture bindings, unit/check mappings, and `content_hash`.

The source plan and browser-run input currently differ by five substitutions from
`Workstation-*` to `Webstation-*` and the browser SPA path. The browser-run input itself
labels this as an “Operator substitution”; the documentation must report that as an artifact
claim, not independent proof of user intent. The recommendation remains conditional on the
operator confirming that substitution is still intended.

### 6.2 Recommendation

Do not regenerate the source QA plan merely to fix browser instructions. Preserve its
accepted scope and the frozen v2 manifest identity byte-for-byte.

Before resuming:

1. Make a recoverable copy or snapshot of the run directory, then record the evidence
   described in Section 6.1. Do not edit `task.json`, manifests, shards, or events by hand.
2. Verify the repository used for the resume is
   `/Users/xuyin/Documents/Repository/qa-skills`, record its revision/dirty state, and verify
   that it contains ADR 0027 migration plus sharded planner/review support. The review
   worktree’s revision is evidence, not authority for the separate resume repository.
3. Verify the existing migration record reports the progress and object artifacts as
   verified/already migrated. Halt on an unknown layout, unreadable manifest, archive
   conflict, or digest drift from the evidence snapshot.
4. Make the missing environment capabilities resolvable:
   - a downlevel server URL for `ENV_ServerPreGate`;
   - privilege-specific users required by the plan;
   - the two-recipient users;
   - Mailpit access/instructions for email assertions;
   - the operator-substituted Webstation browser URL.
5. Preserve secrets in environment-backed configuration; do not write passwords into run
   artifacts or documentation.
6. From the recorded resume repository, run:

   ```bash
   cd /Users/xuyin/Documents/Repository/qa-skills
   bash skills/qa-browser-test/scripts/run.sh --resume BCIN-8194
   ```

   Repeat only through the documented orchestrator manifest loop. After each emitted
   manifest, verify every target/output path is under the recorded resume repository’s
   BCIN-8194 run directory. Halt if a newly emitted path points at the historical
   `.claude/worktrees/...` location or another worktree.
7. Expected progression is: Stage 3 recognizes the migrated shards; Stage 4 emits fresh
   shard/header review manifests; failing reviews append bounded
   `review_rewrite_requested` events; Stage 3 rewrites only named shard/unit scopes; Stage 4
   re-reviews; Stage 4.5 emits a new immutable approval snapshot.
8. After every command/dispatch, compare the frozen manifest file SHA-256, `content_hash`,
   ordered IDs, mappings, dependencies, fixture bindings, and check definitions to the
   Section 6.1 snapshot. Count equality alone is insufficient. Any source-plan scope change
   or frozen-manifest identity change requires stopping this run and creating a new run
   under a new run identifier; it must never be approved as an in-place repair.
9. Require zero placeholder setup lines, resolvable environment slots, clean structural
   validation, and passing shard/header reviews before Stage 4.5 approval.
10. Approve only the newly materialized immutable snapshot, never the pre-migration
   approval target.
11. Proceed to component-verified object creation and bounded batch execution only after
   approval.

Regenerate/refine the source QA plan only if product scope changed, comparison/mining proves
a real scenario gap, the frozen identity is wrong, or a required platform coordinate is
absent. In every such case, stop BCIN-8194 and create a new browser-test run rather than
mutating the frozen identity in place.

Additional halt conditions are: missing required credential variables, unresolvable
environment slots, a failing migration/integrity check, a manifest or plan digest change,
an unexpected current benchmark/repository test regression, exhausted shard rewrite
attempts, unresolved placeholders after rewrite, stale approval-result rejection without a
new snapshot, or any execution dispatch before review and approval are complete.

### 6.3 Latent issues to report

The final docs/report must call out these observed inconsistencies:

- the migrated progress store retains placeholder setup text for every browser unit;
- the legacy review result was not represented as sharded rewrite-request events at
  inspection time, so a new sharded review is needed to route repairs;
- `task.json` stage flags temporarily disagree with the presence of migrated plan/review
  artifacts;
- the old approval manifest predates immutable sharded snapshot approval;
- the environment model cannot currently express every user/server/mail dependency named
  by the plan;
- zero execution evidence exists, despite the run’s age.

Any additional bug claim must include a file path, artifact, command output, or code path
that supports it.

## 7. Recent Enhancement HTML Report

Create:

`docs/recent-qa-skill-enhancements.html`

The report window is 2026-07-10 00:00:00 through 2026-07-24 23:59:59, inclusive, in
`Asia/Shanghai`, using Git commit timestamps (`%cI`) for selection. Start with commits that
touch any of the three skill directories. Include a shared `lib/`, agent, or contract file
only when the same commit also touches a scoped skill, or when a scoped skill directly
imports that file and the report names the dependency evidence. Include cross-skill commits
in every affected capability group but count each commit once in aggregate totals. Exclude
merge commits from enhancement counts while allowing a separate merge/integration marker
on the timeline. Include documentation-only commits in a documentation track, not as runtime
capability enhancements. Organize results by capability, not by a raw commit dump.

Required sections:

- executive summary;
- two-week timeline;
- before/after capability map;
- enhancements by skill;
- cross-skill integration and contract changes;
- benchmark status dashboard;
- BCIN-8194 recovery summary;
- latent issues found during documentation review;
- immediate next work;
- later improvements;
- evidence sources and “as of” timestamp.

The page uses the architecture-diagram visual system, is self-contained, and includes the
standard export toolbar. It may link to local repo documents, but must not depend on local
images or external data at render time.

## 8. Error Handling and Honesty Rules

Operational documentation must use the Section 5.3 benchmark statuses where applicable and
these workflow states:

- **HALT:** an invariant or authentication precondition prevents safe progress.
- **BLOCKED:** a required fixture, dependency, environment, or human decision is absent.
- **STALE:** an artifact/result predates relevant code, fixture, digest, or scope changes.
- **RED · known / RED · unexpected:** use the benchmark distinction from Section 5.3.
- **UNKNOWN:** the review could not execute or verify the claim.

Do not use “green” for a suite that was not run in this review. Do not call BCIN-8194
“resumable” without describing its environment and review prerequisites. Do not recommend
`--allow-stale`, `--skip-confirm`, force-prep, baseline refresh, or manual state edits as
the default path. If such escape hatches are documented, describe the exact risk and the
narrow condition in which they are legitimate.

## 9. Validation

### 9.1 Content validation

- Every new or changed page has an audience, purpose, evidence date, and source paths.
- Every command is copied from current code/package scripts or verified by running it.
- Every local link resolves.
- All three `SKILL.md` files link to the repo-level START HERE guide and their own diagrams.
- Shared terms are consistent across pages.
- No secrets or private raw evidence appear.
- No unfinished authoring marker (`TODO`, `TBD`, `FIXME`, template tokens, or “to be defined
  later”) remains. Evidence-backed descriptions of an existing placeholder implementation
  must be quoted or labeled `INCOMPLETE` and are allowed.

### 9.2 Benchmark validation

- Run every deterministic offline benchmark that is safe in the worktree.
- Run the qa-plan-v2 fixture freshness gate.
- Run LLM/live suites only when their documented prerequisites are available; otherwise
  report them as stale, unknown, or blocked with the missing prerequisite.
- Preserve each command’s real exit code and report path.
- Do not delete or rewrite benchmark evidence to improve results.
- Record the full Section 5.2 evidence schema for every suite.
- An unexpected red, unknown result, or internally inconsistent report blocks completion.
  A known red may be documented only when it reproduces the unchanged baseline/milestone.
  A blocked live/LLM/human prerequisite does not block this documentation-only change when
  the manual names the prerequisite, authority, historical evidence, and exact next action.

### 9.3 Diagram and HTML validation

- Parse every HTML file with an available standards-based HTML parser; malformed HTML blocks
  completion.
- Open every HTML file at 1440×900, 1024×768, and 390×844 viewports.
- Inspect all labels, arrows, legends, boundaries, and summary cards.
- Confirm arrows render behind opaque node masks and do not obscure text.
- Confirm legends sit outside cluster boundaries.
- Confirm no horizontal clipping or overlapping nodes.
- Confirm the export toolbar is present and hidden in print media.
- Exercise the toolbar toggle and confirm the Copy/PNG/PDF actions are present. If clipboard
  or download APIs are blocked by the browser context, record that external limitation;
  missing handlers, console exceptions, or missing controls block completion.
- Crawl every relative/local link from the changed Markdown and HTML files; every intended
  repository target must exist.

### 9.4 Repository validation

- Run relevant targeted tests if documentation-link or presence tests exist.
- Run `npm test`.
- Record failures that predate or are unrelated to this docs-only change separately.
- Inspect `git diff --check`.
- Inspect the final diff for accidental runtime, fixture, baseline, secret, or output
  mutations.

### 9.5 Per-deliverable validation matrix

| Deliverable | Required inputs | Required outbound links | Independent pass condition |
|---|---|---|---|
| Lifecycle guide | Three SKILL files, diagrams, CLI references | All three skills, all diagrams, benchmark manual, recent report | Decision table covers create/refine/compare/mine/resume/regenerate; all links resolve |
| Three overview diagrams | Current phases, artifacts, gates | Lifecycle guide and matching SKILL | Required phase/artifact/human/resume/evidence labels present; viewport checks pass |
| Three zoom-ins | Current runtime contracts/modules | Matching overview and lifecycle guide | Each required technical flow and halt path is present; viewport checks pass |
| `BENCHMARKS.md` | All eight suites and evidence records | Suite READMEs that exist, map, lifecycle guide | Eight-suite set equality; every suite has every Section 5.2 field and valid status |
| Benchmark map | `BENCHMARKS.md`, eight-suite directory set | Manual and real suite READMEs | Section 5.4 parser/link/node/status checks pass |
| Enhancement report | Selected Git history, benchmark evidence, BCIN evidence | Lifecycle guide, benchmark manual | Window/scope rules recorded; required sections present; viewport checks pass |
| Three SKILL links | New canonical/skill docs | Lifecycle guide plus matching overview/zoom-in | Link crawl passes and no frontmatter/command changes occur |

## 10. Acceptance Criteria

The work is complete when all blocking validation gates in Section 9 pass and:

1. A rookie can follow `docs/qa-plan-testing-lifecycle.md` from planning to browser
   execution and choose the correct recovery action.
2. Every skill has a current overview and a readable technical zoom-in.
3. The benchmark manual inventories all eight suites with observed result, freshness,
   caveats, usage, and next action.
4. The BCIN-8194 recommendation preserves scenario identity and explains why source-plan
   regeneration is not currently needed.
5. The recent two-week enhancement report renders as a polished standalone HTML page.
6. Every latent-bug claim is evidence-backed and clearly separated from implemented fixes.
7. Allowable external live/LLM/human prerequisites are reported as `BLOCKED` with evidence;
   no unexpected red, unknown result, malformed page, broken link, repository-test failure,
   or identity drift remains.

## 11. Implementation Sequence

1. Capture current benchmark results and source evidence.
2. Write the repo-level lifecycle guide.
3. Update/create the three overview diagrams.
4. Create the three technical zoom-ins.
5. Write the benchmark operator manual and map.
6. Produce the two-week enhancement HTML report.
7. Link the documentation from each skill.
8. Validate content, links, benchmarks, HTML rendering, and repository tests.
9. Summarize findings and recommended runtime follow-ups without implementing them.
