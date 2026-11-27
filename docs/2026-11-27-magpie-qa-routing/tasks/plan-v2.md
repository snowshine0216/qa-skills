# Implementation plan: Magpie QA routing V2

Source spec: [SPEC-v2-auto-routing.md](../SPEC-v2-auto-routing.md) · V1: [SPEC.md](../SPEC.md), [plan.md](plan.md) · Checklist: [todo-v2.md](todo-v2.md)

V1's `plan.md` and `todo.md` still have open items: Copilot recheck, the Cowork window test, and the routing of the remaining skills. They stay as they are. V2 uses separate `-v2` files so neither plan overwrites the other.

## Overview

Move group definitions and route rules into the repository as data. Apply them to the pilot with one command. Route subagents automatically inside `cc-magpie`. Show the same data in `/model`, `cc-magpie routes`, and a reference doc, with tests that keep all three in sync. Replace the `node …` gateway commands with `cc-magpie gateway …`, including install and uninstall through launchd. Add a Desktop group mode.

## Architecture decisions

- **Data, then derived views.** These modules hold plain frozen data:
  - `groups.mjs`: groups, members, effort, and status
  - `agent-routes.mjs`: agent routes and tier defaults
  - `route-policy.mjs`: the V1 matrix, unchanged

  Pure functions derive everything else from that data: Magpie group arguments, picker options, the routes table, and the hook's decision. I/O stays in `cli/`.
- **Subcommand router.** `cli/tui.mjs` becomes a thin dispatcher. Each subcommand lives in `cli/commands/<name>.mjs`, which keeps every module under about 200 lines. The V1 `--magpie*` flags map onto the new `magpie` subcommand.
- **Automatic routing uses `--agents` (mechanism B), decided by the Task 1 spike on 2026-11-27.**
  - Mechanism A failed. A `PreToolUse` hook's `updatedInput` is checked against the `Agent` tool's schema, which only accepts `sonnet | opus | haiku | fable`, so `group/<id>` is rejected.
  - Mechanism B passed. An `--agents` entry with `model: "group/qa-sonnet-medium"` reached Magpie as `requested_model = group/qa-sonnet-medium` and was served by Sonnet at medium effort.
  - An `--agents` entry also overrides a project `.claude/agents/` agent of the same name.
  - Claude Code logs `unrecognized_model` for `group/` IDs but sends them unchanged.
  - Evidence: `output/magpie-qa-routing/2026-11-27-v2/task1-hook-spike.json`.
  - Task 7 therefore builds `--agents` JSON when the session starts. It reads each routed `.claude/agents/*.agent.md` file (frontmatter plus body), keeps the prompt, tools, and other fields, and replaces only `model`. A pure function does the transform, and a test proves that only `model` changes.
- **Sync is a full replace per group by name.** Group IDs come from names, so `magpie group add <name> …` replaces an existing group, and a replacement can't leave stale members behind. `check` compares what `magpie groups` reports with the definitions. Wrapper groups sync after the base pools they contain.
- **launchd, not `magpie daemon`.** The pilot needs its own profile, port, Code Mode, and proxy preflight, which `magpie daemon` doesn't carry. The plist runs `node <repo>/lib/magpie-routing/cli/serve.mjs` with absolute paths. A pure function renders the plist so it can be tested. `ThrottleInterval` keeps a failing preflight from respawning in a tight loop.
- **Desktop through `magpie claude-desktop <tier> <model>`** in the pilot profile. `direct` writes the V1 values back from a constant. No snapshot file is kept.

## Dependency graph

```
1 hook spike ──────────────────────────────┐
2 groups data ──→ 3 groups sync/check ──→ 4 probe & verify members
                       ▲                                 │
5 command router ──────┘                                 │
2 ──→ 6 agent routes data ──→ 7 automatic routing ◀── 1, 4, 5
2 ──→ 8 /model from groups
2, 6 ──→ 9 cc-magpie routes ◀── 5
5 ──→ 10 gateway start/stop/status/logs ──→ 11 gateway install/uninstall
4, 5 ──→ 12 desktop groups/direct
2 ──→ 13 fallback fixture
2, 6, 9, 13 ──→ 14 reference doc and drift test
all ──→ 15 final verification and rollback
```

The riskiest task, the hook spike (1), went first. It chose `--agents`, which changes only Task 7.

## Task list

See [todo-v2.md](todo-v2.md) for acceptance criteria, verification, and files for each task.

### Phase 1: Foundation
- [x] Task 1: Hook spike: done, `--agents` chosen
- Task 2: Group definitions as data, with invariant tests
- Task 3: Command router (`cc-magpie <subcommand>`) with `magpie` passthrough

**Checkpoint A:** `npm test` passes. The spike decision is recorded in this plan. Groups data and the router are merged. Review before any live pilot change.

### Phase 2: Groups live
- Task 4: `cc-magpie groups sync|check`
- Task 5: Probe and verify pending members, then sync the pilot

**Checkpoint B:** `groups check` exits 0 against the pilot. Every verified member has a recorded probe. The Opus, Sonnet, and Haiku pools are live, minus pending members.

### Phase 3: Automatic routing and visibility
- Task 6: Agent routes and tier defaults as data, cross-checked with the matrix
- Task 7: Automatic routing in `cc-magpie` through generated `--agents` JSON
- Task 8: `/model` built from the groups data
- Task 9: `cc-magpie routes [--json]`

**Checkpoint C:** Spec criteria 3–6 hold, with a captured `/model` screenshot and usage CSV.

### Phase 4: Gateway and Desktop
- Task 10: `cc-magpie gateway start|stop|status|logs`
- Task 11: `cc-magpie gateway install|uninstall` (launchd)
- Task 12: `cc-magpie desktop groups|direct|status`

**Checkpoint D:** Spec criteria 7 and 8 hold. `node …/serve.mjs` is no longer needed in any documented flow.

### Phase 5: Fallback proof and docs
- Task 13: Fallback fixture for every pool and wrapper, including the observed 4xx behavior
- Task 14: `docs/reference/magpie-routing.md`, with the old README removed, links updated, and a drift test
- Task 15: Final verification and rollback rehearsal

**Checkpoint E (complete):** All ten spec success criteria are met with evidence under `output/magpie-qa-routing/<date>-v2/`. Ready for review.

## Parallel work

Tasks 10–12 (gateway and Desktop) don't depend on routing and touch different files, so they can run alongside Phase 3 once Task 3 lands. Tasks 8 and 9 are independent of each other. Every live pilot change (Tasks 4, 5, 7, 11, 12) runs one at a time, because they share one gateway and one profile.

## Risks and mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| The hook can't set a `group/` model | Resolved | Task 1 proved the hook is rejected and `--agents` works. |
| `--agents` drifts from `.claude/agents/*.agent.md` | Med | Generate it from the agent files when the session starts, changing only `model`. A test compares the prompt and tools fields. |
| Bedrock Sonnet or Haiku IDs or efforts don't work | Med | The members stay pending. Pools run with the subscription alone, and `routes` shows the gap. |
| Pilot Claude subscription sign-in is stale | Med | Task 5 probes it first. If it fails, stop and ask you to sign in again in the pilot profile. Never copy credentials. |
| `group add` replace semantics differ from the help text | Med | Task 4 runs a disposable `qa-sync-probe` group first and checks it with `magpie group <id>`. |
| The launchd job loops on a failed preflight | Med | `ThrottleInterval` plus a log file. Task 11 rehearses with a forced preflight failure. |
| Reserved subcommand words collide with prompts | Low | Document `--`. The V1 flags keep working. |
| Copilot quota stays exhausted | Low | The Copilot member stays pending. Opus pools run Bedrock → subscription until the recheck. |

## Open questions carried from the spec

Haiku effort `low`, Bedrock Haiku ID, Sonnet tier default (`high`), Desktop Code tab routing, and pilot sign-in. The plan uses the spec's assumptions. Task 5 settles the two ID and sign-in questions with probes. Desktop Code tab routing stays deferred until after Task 7.
