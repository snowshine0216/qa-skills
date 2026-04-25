# qa-browser-test — Stage Reference

## Stage 2.5 — Profile Collection (Orchestrator-Driven)

Stage 2.5 emits `spawn_manifest_profiles.json` when any profile is missing fields or conflicts
with runtime values. Read `type` from the manifest:

**`type: "profile_collection"`** — for each entry in `manifest.profiles[]`:

1. Show `used_by[]` so the user sees which objects/scenarios depend on this profile.
2. For each `conflicts[]` entry, `AskUserQuestion` with three choices:
   - Use runtime value `<X>` and update registry
   - Use runtime value `<X>` for this run only
   - Keep registry value `<Y>` (ignore runtime)
3. For each field in `missing[]`, prompt once (passwords too — see Registry Secrecy Contract below).
4. If `supporting_objects_prompt: true`, ask once per profile whether any existing
   datasets/attributes/filters should be recorded; repeat until blank.
5. Merge answers into `known`; write `profiles_snapshot.json` with just the profiles this run
   touched. Update the global registry at `manifest.registry_path` for every field not marked
   "this run only".
6. Call `--resume <RUN_ID>`.

If nothing to prompt (no `missing`, no `conflicts`), write the snapshot directly and mark
`completed` without emitting a manifest.

## Registry Secrecy Contract

`~/.qa-skills/qa-browser-test/profiles.json` stores test-environment credentials in plaintext
JSON (mode `0600`; parent dir mode `0700`).

- **Never commit** the registry
- **Never copy** it to shared locations
- **Never reuse** production credentials
- `environment.json` carries only a `pass_env` reference — safe to preserve alongside runs

## Stage 4.5 — User Plan Approval (Orchestrator-Driven)

Stage 4.5 emits `spawn_manifest_user_approval.json` and exits. Read `type` from the manifest:

**`type: "user_plan_approval"`**:
1. Read `test_progress.md` at `manifest.test_plan_path`. Summarise: total scenarios, P1/P2
   breakdown, object count.
2. `AskUserQuestion`: **A) Approve** — proceed to object creation, or **B) Revise** — free-text
   feedback (what to add, fix, or change).
3. Write `<runDir>/user_approval_result.json`:
   - Approved: `{ "approved": true }` → call `--resume`
   - Feedback: `{ "approved": false, "feedback": "<text>" }` → call `--resume`; pipeline resets
     Stages 3–4 and re-dispatches the planner with the feedback. The approval gate re-appears
     after the re-run.

**`type: "user_plan_revision"`** — Stages were reset; call `--resume` immediately (no user
prompt). Pipeline reruns Stages 3–4 then re-presents the approval gate.

**`--skip-confirm`**: Stage 4.5 auto-completes with no user prompt. There is no iteration cap
on the human-driven loop — each feedback cycle is recorded in `run.json.spawn_history` and
`task.user_plan_approval_iteration`.

## Stage 5 — Object Creation (Orchestrator-Driven)

Stage 5 emits `spawn_manifest_objects.json` and exits. The main session takes over:

1. **Approval prompt** via `AskUserQuestion`: proceed with creating N standalone files and M
   strategy objects?
2. `env_info` is pre-filled from `profiles_snapshot.json` (Stage 2.5) — no per-object env
   prompts.
3. **Standalone files**: spawn `qa-standalone-file-creator` subagents (one per file); each
   invokes `Skill({skill:"strategy-test"})` for relevant topic context.
4. **Strategy objects**: orchestrator drives browser creation via playwright-cli skill; invokes
   `Skill({skill:"strategy-test"})` for relevant topic context.
5. **Bookkeeping**: after each success, flip `created: true` in `objects_to_create.json`,
   update `test_progress.md`, and update `task.json`/`run.json`.
6. Call `--resume` when all items are `created: true`.

**Resume semantics**: already-`created: true` items are skipped — kill mid-stage and resume,
only uncreated items re-run.

No `needs_user_input.json`, `needs_approval.json`, or `--platform-config`. All prompts are
inline via `AskUserQuestion`.
