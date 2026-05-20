# MASTER-PLAN — execution rules

## Branch

- Single feature branch: `claude/qa-plan-orch-ac-gesture` cut from `main`.
- One commit per IN-scope task using the commit messages provided verbatim in the source plan.
- Open ONE PR at the end (after Task 008 passes).

## Per-task workflow

Every IN-scope task:

1. Read the spec from the source plan section (`items/<id>-spec.md` points back to it).
2. Write/extend tests **first** (TDD — the plan has the exact test bodies).
3. Run `npx vitest run <new-test>` and confirm RED.
4. Apply the production change with the exact diff in the plan.
5. Run focused test → confirm GREEN.
6. If snapshot impacted, run `npx vitest run … -u` and inspect `git diff` for the snapshot file. Reject any unrelated snapshot churn.
7. Run the broader regression set listed in the task.
8. `git add` only the files named in the task and commit with the task's commit message.
9. Update `PROGRESS.md`.

## Subagent dispatch

Implementation per task is small (typically <100 lines) and the plan is self-describing. To keep this fast and avoid orchestration overhead, the orchestrator (this session) will implement Tasks 001-007 directly using Edit/Write and run vitest inline. Subagents are reserved for any task that exceeds 250 lines of mechanical change or that requires deep file exploration.

Rationale: skill plans designed for `subagent-driven-development` typically only need a subagent when the work would otherwise blow out the orchestrator's context. Each task here touches 1-3 files with verbatim diffs in the plan.

## Snapshot policy

Three tasks (003, 004, 006) touch the byte-identical snapshot `phaseDescriptions.byteIdentical.test.mjs.snap`. We update the snapshot **once per task** with `-u`, then `git diff` to verify the diff is limited to the intended phase (phase3 for 003, phase4a for 004, phase5a for 006). Any unintended snapshot churn rolls back the change.

## Quality gates

- Each task ends with the focused test green AND the broader regression set listed in the plan green.
- Task 008 = full skill suite (`npm test --silent`) exits 0.
- A fixture backfill commit is allowed (and expected) if Task 008 surfaces legacy fixtures lacking the new auto-satisfied marker.

## Stop conditions

Per autodev-loop default plus:

- If snapshot diff contains UNINTENDED phase churn: stop, do not commit, investigate.
- If `phase5aAcceptanceGate` test breaks unexpectedly in Task 007 because existing fixtures lack the new audit section: fix the fixtures inline (legitimate Task 008 backfill) and proceed.
