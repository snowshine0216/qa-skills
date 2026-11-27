# Spec: qa-wdio-fix-jobs (direct) writes its task metrics — V1

Status: proposed · Module `fixjobs-metrics` of the [capability map](capability-map-metrics.md) · Depends on: contract-ext
Code style, commands and conventions: the same as [SPEC-plan-run-metrics](SPEC-plan-run-metrics.md) (pure builders, I/O only at the CLI edge, TDD, tests under `test(s)/`).

## Objective

A direct qa-wdio-fix-jobs run records its cost, time, outcome and the human approvals it waited for. The `--case` mode
inside automation-review fix folders is already covered by automation-review's `script_fix` records and does not change.

## Facts (2026-11-26)

- **Run folder:** `output/qa-wdio-fix-jobs/<folder>/`, a free-form name with no run id.
- **Stamps and trace:** stamped verbs open and close trace stages (`validate`, `scan`, `pr-body`, `record-pr`).
- **No end verb:** the run ends with the end stamp and the telemetry epilogue.
- **Approval:** human plan and reuse approval writes `approval.approved_at` and `authorization_digest` into
  `work/fix_plan.json`. Each assertion change needs its own approval.
- **Outcome:** `events/pr-link-*.json` with the job, failed TCs and build.
- **Subagents:** none.
- **Runtimes:** both Codex and Claude are used.

## Design

- **Round:** one approved fix plan, identified by `authorization_digest`. A new digest is a new round, and work before
  the first approval is round `draft`.
- **Record:**
  - `task_type: "wdio_fix_run"`, `task_id: "wdio_fix:<folder>:<digest8|draft>"`, `run_id: <folder>`,
    `round_id: "<folder>@<digest8|draft>"`.
  - `agent_verdict`: `pr-opened`, `proposal-only`, `failed` or `in-progress`.
  - `context`: the job names (joined with `;`), `failed_tc_count`, `build` and `pr_count`.
- **Attempts:** one per session window.
- **Steps:** the trace stages, plus a `(between steps)` step. That step holds the agent's editing work, which is most of
  the cost. A new `plan-review` gate stage runs from the halt to `approved_at`, and supplies the gate clock.
- **When:**
  - `record-pr` writes the record.
  - A new `run.sh metrics --run-dir <dir>` verb writes it too, and SKILL.md runs it just before
    "Telemetry (run last)".
  - Both are best effort.
- **Human effort:** at the plan and reuse approval, `--activity plan-approval`. At each assertion approval,
  `--activity assertion-approval`. Both go through `cli/effort.mjs`, which SKILL.md tells the agent to call after
  asking the owner.
- **Codex:** the cost is `unavailable`. Tokens are kept only if the runtime reports them, as a step with a null cost.
- **SKILL.md:** a `## Metrics` section and `version: 0.2.0`.
- **Adoption:** the skill is added to `ADOPTED` and `ADOPTED_SKILLS`. The scorecard's `fixdirect` cost reads records.

## Testing

- **Pure:** draft-only, one approved round with a PR, and two digests (two rounds). Codex is `unavailable`.
- **I/O:** a `record-pr` subprocess test on a temp folder writes a valid record. A `run.sh metrics` smoke test.

## Success criteria

- Each approved plan digest has exactly one valid record.
- The approval wait and the reported minutes are visible.
- `--case` folders are untouched (there is a test).
