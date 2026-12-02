---
name: qa-wdio-author
disable-model-invocation: true
description: Author Library WDIO from a QA plan into a skill-managed web-dossier worktree via an approved automation contract, with halt/resume and local+CI gates.
version: 0.2.0
command: bash skills/qa-wdio-author/scripts/run.sh
---

# qa-wdio-author

Authors Library WDIO from any supplied test/QA plan or approved `qa-plans` automation rows into a **skill-managed** web-dossier worktree (`WEB_DOSSIER_ROOT` / `QA_WDIO_WORKTREE`), never a Documents checkout. The machine authority is the approved `ledger/automation_contract.json` plus `context/page_object_reuse.json`. Halt/resume is CLI.

- Halt taxonomy: [references/halt.md](references/halt.md)
- Stage legend (`GENERIC_V2_PIPELINE`): [references/stage-legend.md](references/stage-legend.md)
- Supplied plan, paste and attachment readers: [references/plan-input.md](references/plan-input.md)
- Automation contract: [references/automation-contract.md](references/automation-contract.md)
- Local-green: [references/local-green.md](references/local-green.md)
- CI-green: [references/ci-green.md](references/ci-green.md)
- API-only specs (`modes: ["api"]`, REST/socket clients, no page objects): [references/api-specs.md](references/api-specs.md)
- Orchestrator dispatch: [Grok subagent dispatch](../../docs/reference/grok-subagent-dispatch.md)

## QA workflow entry

Treat a `qa-workflow` handoff of a direct, unambiguous user request to create new Library WDIO automation as this skill's explicit invocation. Require a feature plus a supplied QA plan or eligible QA run, and resolve the automation user through the existing intake. Save the user's verbatim request with `--request-file`. Ask whether WDIO coverage is intended when the user asks only to “create an automation.”

The handoff authorizes intake and planning. It gives no approval before authoring. Stop at the automation contract halt and require the existing approval before authoring specs or page objects. A failing Jenkins round routes to `automation-review`; a request to repair named failed WDIO jobs routes to the direct-only `qa-wdio-fix-jobs` workflow.

## Usage

```
Usage: bash skills/qa-wdio-author/scripts/run.sh <FEATURE> [--env <alias>] [--env-url <https Library URL>] \
  (--qa-plan <path> [--plan-text <extracted-text>] | --qa-run <feature/runs/run>) --automation-user <name> [--ineligible-user <name>] \
  [--user role=username] [--password-env role=ENV_VAR] [--bind-map <path>] \
  [--ci-job <name>] [--request-file <path>] [--supersede-run <id>] \
  [--resume] [--legacy-plan] [--run-id <id>] [--approve-plan] [--plan-feedback FEEDBACK_FILE] [--human-minutes <n>]
```

- `FEATURE` is required (usage exit **1** if missing).
- `--env <alias>` and `--env-url` resolve against validated config. Env does not halt.
- `--password-env` stores an environment **name** on `task.role_env`. Argv
  `--params.credentials.password=` stays empty. Never persist secrets.
- `--approve-plan` before the plan halt is usage exit **1**.
- `--plan-feedback FEEDBACK_FILE` at `plan-unconfirmed` revises the plan; it never approves. Mutually exclusive with `--approve-plan`. Refused (exit 1) once `author` or a later stage has started: start a successor with `--supersede-run <id>` and give the feedback at its plan halt.
- `--supersede-run <id>` mints a successor and cannot combine with `--resume`.
- Generic plans and `--qa-run` use `wdio-author-contract/v2`. Verified QPO clarification metadata may enable `wdio-author-contract/v3`; the persisted capability decides. Existing confirmed v1/v2/v3 runs are never upgraded in place. Input-only halted runs can adopt generic intake. `--legacy-plan` remains compatible but is unnecessary for generic plans.
- Operator-ask halt: exit **5**. Local-red, CI-red, and author-gate fail: exit **3**
  (no `HALT_REASON:`). Resolve-run refusal is also exit **3**.
- Always pass `--request-file` with the operator's verbatim request.
- `--human-minutes <n>` (0–1440, with `--resume`) records the owner's minutes for the stop being answered; see [Metrics](#metrics).

## Pipeline

`GENERIC_V2_PIPELINE`: init → inputs → analyze → plan → bind → author →
local_run → pr → ci_job → ci_run → finalize.

Stage labels and halt sites live in [references/stage-legend.md](references/stage-legend.md).
Do not copy that table here.

### Approved run input
Use `--qa-run /path/to/qa-plans/<FEATURE>/runs/<run>` for approved passed cases.
The reader supplies full cases and used objects; successful author confirmation fills Spec. Selection stays fixed on resume. See [input and writeback](../../lib/qa-plans/README.md#automation-author-input-and-writeback).
`--qa-plan` accepts arbitrary filenames and layouts; the input flags are mutually exclusive.

### Analyze

Done when `ledger/automation_contract.draft.json` validates and is promoted.

Default requirement source is the whole supplied plan. Optional adjacent `qa_automation_requirements.json` metadata enriches it; broken or absent metadata cannot reject usable text. Intake freezes the original and text; the planner normalizes all requirements with stable IDs and source references into `context/automation_requirements.json` through a validated draft. See [plan input](references/plan-input.md) for readers and the normalization schema.

May print `SPAWN_MANIFEST:` for `qa-wdio-planner` and exit 0 with cost open. The planner writes three JSON outputs plus conditional whole-plan normalization: source inventory at `context/source_inventory.json`, reuse evidence at `context/page_object_reuse.json`, and the contract draft at `ledger/automation_contract.draft.json`. Agent label is `analyze-wdio-r${round}`. Bounded retry, then halt `analysis-unconfirmed`.

### Plan

Done when `--approve-plan` matches the contract digest and page-object reuse digest
that were displayed together.

Writes the human projection `work/automation_plan.md`. Halt `plan-unconfirmed` until that digest matches. `--plan-feedback FEEDBACK_FILE` archives the prior contract/plan, persists verbatim feedback, and re-enters analyze; it never approves. Attestation covers both canonical JSON artifacts, not the markdown bytes. Mutating either artifact invalidates approval. Feedback: [references/halt.md](references/halt.md).

### Bind

Done when contract-declared keys are mapped, or `binding_requirements` is empty.

Empty `binding_requirements` → bind `not_applicable`, no map, no halt.
Otherwise halt `bind-unconfirmed` until `--bind-map` validates against those
keys only. Never create objects.

### Author

Done when `evaluateAuthorCompletion` passes and author status is `completed`.

Writes only contract-declared paths in the skill-managed worktree. v2/v3 also
require `work/author_coverage_receipt.json` (action and expected anchors per
procedure step, plus cleanup). Missing receipt → spawn `implementer`.
Receipt present and gate fail → exit **3**, author stays `in_progress` for
`--resume`. `nextAfterAuthor` is the continue/spawn/fail seam. Mechanical
helpers create `config_path` only when absent; they never wholesale-replace
an existing ConfigFile and never generate spec bodies.

Before author dispatch or helper writes, require the repository WDIO pre-commit hook installed
and the approved reuse identities to match. Run the direct
repository checker independently against each existing spec. A missing spec is
allowed only on the first approved create dispatch; it must exist and pass before
author completion. An old receipt cannot replace a fresh source check. Specs call
no `$`/`$$`, including bracket notation (`browser['$$'](...)`); locators belong in
the owning page object.

### Local, PR, CI, finalize

Done when local-green, the authored-repo PR, CI-green, and finalize each close as in [references/local-green.md](references/local-green.md)
and [references/ci-green.md](references/ci-green.md). Halt `ci-job-unconfirmed` until `--ci-job` names a matching leaf whose stored Tester is the automation user, unless the authored spec pins its users in a `tests/wdio/constants/` module (a tracked shared Jenkinsfile resets Tester every run).
Local-red / CI-red are exit **3** (no `HALT_REASON:`). Password env is a name on `task.role_env`.

Author completion, local execution, and PR creation each repeat hook status,
the direct repository checker, approved reuse identity, and actual changed-path
validation. Local execution and `addCommitPush` stop before side effects on any
failure.

**A feature PR opened outside the `pr` stage must be recorded (mandatory):**
`bash skills/qa-wdio-author/scripts/run.sh record-pr <FEATURE> --run <run-id> --url <PR url>`; see [references/record-pr.md](references/record-pr.md).

Inputs halt `inputs-unconfirmed` until one input mode and `--automation-user` (and `--ineligible-user` when the plan requires it) are confirmed,
and the supplied plan text is readable. Zero automatable cases produce an explicit analysis planning gap; no empty executable contract is promoted.

## Halt / resume

Operator-ask tokens: `inputs-unconfirmed`, `analysis-unconfirmed`,
`plan-unconfirmed`, `bind-unconfirmed`, `ci-job-unconfirmed`. Each prints
`HALT_REASON:` and `NEXT_ACTION:` and writes `halt_<stage>.md`. Resume with
`--resume` after required outputs exist. Details: [references/halt.md](references/halt.md).

## Orchestrator loop

`analyze` and `author` may print `SPAWN_MANIFEST: <path>` and exit 0 with cost
left open.

1. Read the manifest. `dispatch.agentName` is `qa-wdio-planner` (analyze) or
   `implementer` (author). Forward `args.task` **verbatim**.
2. On Grok, dispatch per [Grok subagent dispatch](../../docs/reference/grok-subagent-dispatch.md).
   Write the parent-attested receipt at `dispatch_receipt_path`.
3. After the required outputs exist, re-run with `--resume`. Do not re-spawn a
   completed dispatch.

## Output

```
<primary-checkout>/output/qa-wdio-author/<FEATURE>/runs/<run-id>/
├── ledger/automation_contract.json
├── ledger/history/
├── context/automation_requirements.json
├── context/source_inventory.json
├── context/page_object_reuse.json
├── context/plan_feedback/
├── work/automation_plan.md
├── spawn_manifest_analyze.json
└── work/
    ├── spawn_manifest_author.json
    ├── author.prompt.txt
    ├── author_spawn_receipt.json
    ├── author_coverage_receipt.json
    ├── reuse_preedit.json
    ├── author-diff.txt
    └── author-validation.json
```

WDIO writes go in the skill-managed worktree (`WEB_DOSSIER_ROOT` /
`QA_WDIO_WORKTREE`), never a Documents checkout.

The run root is the **primary checkout** (`QA_SKILLS_MAIN_ROOT` override). A
Grok/Codex/Claude managed clone is not the data root.

## Metrics

Every exit (spawn, halt exit **5**, fail, finalize) writes or rewrites the run's one `qa-task-metrics/v1` `wdio_author_run` record (task `wdio_author:<run-id>`, round `<FEATURE>@author-<run-id>`) at `<run-dir>/metrics/`, after the end stamp; older versions stay in `metrics/versions/`. It has one attempt per session (its `receipts/` stamp window), a step per stage with the `qa-wdio-planner` and `implementer` cost on analyze and author, `local_run`/`ci_run` machine time, and each halt gap as a `gate` step. Cost comes only from the session transcripts, else `unavailable`. The write is best effort: a problem is one `METRICS_WARNING:` line and never changes the exit code. Rewrite on demand: `bash skills/qa-wdio-author/scripts/run.sh metrics <run-dir> [--dry-run]` (`--dry-run` prints the record JSON and writes nothing).

**Owner minutes (coordinator):** before resuming any stop, ask the owner how many minutes they spent on it, then add `--human-minutes <n>` to the resume (`--approve-plan`, `--plan-feedback`, `--bind-map`, `--ci-job`, the inputs flags, or plain `--resume` at `analysis-unconfirmed`). It appends one `qa-human-effort/v1` entry to `<run-dir>/metrics/human-effort.jsonl` whose activity is the halt reason answered; an invalid `<n>` is usage exit **1** before anything runs. Effort not tied to a resume verb: `node lib/task-metrics/cli/effort.mjs --run-dir <run-dir> --skill qa-wdio-author --activity <slug> --minutes <n> --round <FEATURE>@author-<run-id>`.
