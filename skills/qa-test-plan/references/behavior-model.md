# Behavior model guide

Optional. For a **stateful Library report feature** only, the plan may add a TLA+ feature module on the
[report base model](models/report-editor/README.md) and check that every base × feature arrow maps to a case or a
disposition. The [report-editor README](models/report-editor/README.md) is the contract (what the base gives, the
hooks, how to write a module). The bases are entries of a registry keyed by surface ([models README](models/README.md));
plans use **active** bases only (`report-editor` today). This guide says when to use it, how to work with it, how its
results become plan rows, and how it and its backlog stay current.

## What it is, and what it is not

The model describes the product's **requirements as the sources state them** and as the base probes observed them.
It does not describe the product's code. It finds requirement gaps (combinations no source answers) and lists the state
combinations the plan must cover. It is **not** a bug detector: in the blind backtest (ADR 0058) the composed models
reached the escape path for 2 of 3 sealed escapes (plus the alternate), but no blind rule broke on its own escape path.
Only running the product (the plan's cases) checks the product. When the plan cites the model, add this line to
Context: "Behavior model: [model/](model/) models the requirements as sourced, not the product; it lists the state
combinations this plan covers and finds no defects by itself."

## When to use it

Use it when the feature's behavior meets the report working instance: an edit that must survive or be dropped by
template edits, execute, pause/resume, undo/redo, re-prompt, save, Save As, close, browser Back, or timeout. A
feature dialog or a per-definition setting usually qualifies; a pure rendering or formatting change usually does not.

Skip it, with a one-line reason in Context, when:

- the feature never changes the definition or the instance state (read-only display, export, styling);
- the surface has no `active` base in the registry (dashboards and documents need their own base, models README,
  "Adding a surface"; a `candidate` base is for backtests only; Workstation is not modeled);
- the owner declines it.

## Steps (skeleton stage, step 6: after the draft's case list, before the freeze)

1. **Folder.** Create `<feature-dir>/model/` with one `.tla` that EXTENDS the active base's module
   (`ReportWorkingInstance` for `report-editor`), its `.cfg` (same name) and one `view-*.ts` (report-editor README,
   "Writing a feature module"). The tools find the base from that `EXTENDS` line through the registry.
2. **Sources.** Cite a source for every action and rule in a comment: an AC, a Figma frame, a linked defect, a
   comment, or a base row (S<n>, P<n>). An element with no source is an *Inference*: mark it so and add an Open
   question. Never copy a PR's code into the model: code findings stay in the briefing and become alignment rows.
   Record the revisions read (Jira updated date, Figma version) in the module header.
3. **Small constants.** Bound versions and values to the fewest that still show every behavior (two values, two or
   three versions). Set `WithTemplate = TRUE` only when the feature touches new reports, templates or Save As. Aim for
   a run under a minute; B3 took about 10 s and c1 about a minute and 4.5 GB.
4. **Run.** `bash skills/qa-test-plan/references/models/run-feature.sh <tla> <cfg> <view>` on the files in
   `model/`. With no out dir the
   report and chart land in the primary checkout's `output/qa-test-plan/models/<module>/<UTC stamp>-<cfg>/`, from any
   linked or managed worktree (a standalone clone uses its own `output/`). Read `out/report.md` and turn each result into a plan row (next section).
   The run also writes `run.json` (`formal-tlc-run/v1`) beside `out/` and, because the module sits in
   `<feature-dir>/model/`, appends a `check` pointer to `<feature-dir>/formal/runs.jsonl`. Both carry
   `featureRulesBroken`: the broken rules that are not base rules (step 5), read from the base cfg the registry names.
   Rerun after every model change: the coverage check reads the latest `check` run of the module now in `model/`.
5. **Able to fail.** Copy the module, cfg and view to a scratch folder outside `model/` (the coverage check refuses a
   second module there), break the copy once on purpose (drop a guard, or change what an edit stores) and run
   `bash skills/qa-test-plan/references/models/run-feature.sh <copy.tla> <copy.cfg> <copy view> --purpose able-to-fail --feature-dir <feature-dir>`.
   A **feature rule** must break: a broken rule that is not a base rule (an `INVARIANT` of the surface's base cfg,
   `ReportWorkingInstance.cfg` for `report-editor`), not a `REACH_*` target and not the deadlock check. If no variant
   breaks any feature rule, the rules are too weak: add or sharpen one before
   trusting a pass. Record the variant and the rule that caught it in `model/coverage.md`, under the table. The
   coverage check fails until some `able-to-fail` run in `formal/runs.jsonl` broke a feature rule (its
   `featureRulesBroken` is not empty). The scorecard's `formal.tla.able-to-fail` uses the same field, so a rule the
   check run also breaks still counts when it is a feature rule.
6. **Coverage.** `node skills/qa-test-plan/scripts/check-model-coverage.mjs <feature-dir> --list` starts
   `model/coverage.md`. Fill "Covered by" with `TC-n` or `Not tested: <reason>`. Below it, after a heading (a table
   must not follow another without a line between them), add the **Results** table, one row per result of the latest
   `check` run plus any base gap:

   | Result | Kind | Went to |
   |---|---|---|
   | `INV_F2` | rule-break | Q3 |
   | `REACH_DE_AFTER_EXECUTED_UNSAVED_TEMPLATE` | reach | TC-04 |
   | `INV_ASK` | base-rule | BG-10 |

   **Kind** is `rule-break` (a feature rule), `reach`, `deadlock`, `base-rule` or `base-gap`. **Went to** is `Qn`,
   `Align n`, `TC-n`, `BG-n` (a list is fine: `Q3, Align 2`) or `none: <reason>` (next section says which). Then run
   the check without `--list` until it exits 0. It fails when an arrow has no row, when a rule broken in the latest
   `check` run has no Results row (or the wrong kind), or when no `able-to-fail` run broke a feature rule; each run
   writes `<feature-dir>/formal/coverage.json` (`formal-coverage/v1`) for the scorecard. A large table (c1: 199 arrows) is real authoring work: group arrows into one case with
   variants where the steps differ only in the base step, as the variants guide allows.
7. **Plan row, then back to SKILL.md.** Add the plan's one Coverage row,
   `| Behavior model ([model/coverage.md](model/coverage.md)) | ... |`, naming the cases the table uses, and continue
   with SKILL.md step 7. Its freeze also records the sha256 of every file in `model/` and of the base files the module
   extends, with the base's surface and contract (`draft.frozen.json`, `model`). At SKILL.md step 9, copy the arrow table (not the Results table) unchanged into the briefing's "State
   combinations (behavior model)" section, and copy it again whenever it changes: `check-briefing.mjs` fails when
   the copy or the Coverage row is missing or differs, or when a Coverage row links a missing `model/coverage.md`.

## From TLC results to the plan

| Result | What it means | Goes to |
|---|---|---|
| A feature rule breaks | The sources allow a path that the rule says must not happen, or the rule is wrong | Open question (owner or designer) with the shortest path; an Align with developers row when only a developer can answer. Never weaken the rule or the model to make it pass |
| A `REACH_*` target "breaks" | The combination is reachable (a reach target is an INVARIANT written as "never reaches X"; report-editor README step 10, B3) | A case, or a variant of one; its shortest path seeds `Pre:` and the steps in the detailed stage |
| A base rule breaks (`INV_ASK`, `INV_NOLOSS`) | Observed product behavior, already an open base question | Nothing new, unless the feature loses its own data on that path: then a case and a Must-know or risk line |
| Deadlock | A model error, or a feature dialog with no way out | Fix the model, or an Open question when the sources give no exit |
| An uncovered arrow | A base × feature combination with no case | A case, or `Not tested: <reason>` in `model/coverage.md` |
| A base gap (the feature needs behavior the base lacks) | The base contract does not cover the feature | An Open question in the plan, a `base-gap` row in the base backlog (below) and a base change through a pull request; never patch base variables from the module |
| An escape the base cannot reach | The base lacks a state or step the escape path needs | An Open question and an `unreachable-escape` backlog row |
| TLC runs out of time or memory | Constants too large | Shrink the constants (step 3) |

A model result is a finding about the requirements, not a defect. A defect needs a product run. Each TLC result in
the table above becomes a row of the Results table in `model/coverage.md` (step 6), with the target it went to.

## Drift check

On every resume, before the plan advances:

- **Base since the freeze.** `model.surface` in `draft.frozen.json` names the base (`report-editor`) and
  `model.base` holds the sha256 of its files keyed by file name (`ReportWorkingInstance.tla`, `view.ts` and
  `ReportWorkingInstance.cfg` in `references/models/report-editor/`; the cfg's INVARIANTs decide which broken rule is a
  base rule). When one differs, the base changed after the draft: rerun the module and the coverage check (the base
  README contract version, against `model.contract`, says whether the module itself must change). A freeze from before
  the cfg was hashed has no `ReportWorkingInstance.cfg` entry; that alone is not drift. When `draft.frozen.json` has no
  `model` key (a rebuilt freeze, or the model came after the freeze), or `model.surface` is null, rerun them once.
  `model.surfaceReason` (with a warning from `freeze-draft.mjs`) says why no surface resolved when `model/` held
  `.tla` files.

- **Feature sources.** When Jira, a comment or the design changed after the revisions in the module header, the model
  is stale: update it, rerun it and the coverage check, then continue.
- **Library build.** The base carries a build stamp in its README and in its registry entry (`build`). When the build
  under test differs, rerun
  the probes in [models/report-editor/probes.md](models/report-editor/probes.md). No build was recorded on 2026-11-24 (the UI and `/api/status`
  show none), so until one is: rerun the probes on the first plan after the test environment's Library is upgraded or
  redeployed, and record the build (About dialog, release notes or the deployment record) and date in the stamp and
  in `registry.json`. When a verdict changes, add a `probe-drift` backlog row; the base changes (below) before any
  plan uses it. A probe list stale for more than one release is a revisit trigger in ADR 0058.

## The base backlog

Each base keeps a backlog beside it ([report-editor/backlog.md](models/report-editor/backlog.md)): one table,
`| ID | Opened | Kind | Item | Source | Status |`. IDs are `BG-n`, and a number is never reused. Kind is
`base-gap`, `unreachable-escape`, `probe-drift`, `open-constant` or `open-question`. Status is `open` or
`closed: #<PR> <date>`. This is the improvement loop:

1. **A feature run feeds it.** A run that hits a base gap, an escape the base cannot reach, or a probe verdict change
   adds a backlog row (the next free `BG-n`, today's date, the kind, and a Source that cites the plan folder) as well
   as the plan's open question. A plan folder adds open rows only: it never edits the base or a closed row.
2. **A base pull request closes it.** The PR names the `BG-n` rows it closes and marks each
   `closed: #<PR> <date>` (next section).
3. **The scorecard counts it.** Rows are counted by surface, kind and status.

`node skills/qa-test-plan/scripts/check-base-registry.mjs` fails on a malformed backlog: a duplicate ID, a bad kind
or a bad status.

## Keeping the base current

The base lives in the skill (`references/models/<surface>/`, `report-editor/` for reports) and changes only through
a reviewed pull request, never from a plan folder. A base change:

1. cites the source or probe that motivates it, and updates `probes.md` and the build stamp when a probe moved;
2. reruns the base configs (`bash ../run-feature.sh ReportWorkingInstance.tla <cfg> view.ts` in
   `references/models/report-editor/`), the chart config (`ReportWorkingInstanceChart.cfg`) and the able-to-fail
   variant, and copies the new `report.md` and `chart.mmd` from those run folders into the base folder (the one
   deliberate copy: the base's record is versioned in the skill);
3. passes `RUN_TLC=1 bash tests/qa_test_plan_run_feature.sh`, `RUN_TLC=1 bash tests/qa_test_plan_dump_graph.sh`,
   `node skills/qa-test-plan/scripts/check-base-registry.mjs` and
   `npx vitest run skills/qa-test-plan/scripts/test/registry skills/qa-test-plan/scripts/test/model skills/qa-test-plan/scripts/test/check-model-coverage.test.mjs`;
4. bumps the contract version in the base README and in `registry.json` when a hook, a variable or an action name
   changes, and says which feature modules must be rerun;
5. names the backlog rows it closes and marks them closed.

## Tools

`statechart` is an installed skill, used by name, not vendored. It and `dump-graph.sh` get Java and TLC through mise.
The views need Node 22.18 or later. No credentials are involved: the model is offline.
