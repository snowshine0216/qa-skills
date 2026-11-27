# Magpie QA routing V2 checklist

[V2 spec](../SPEC-v2-auto-routing.md) · [V2 plan](plan-v2.md)

Test commands: `npx vitest run lib/magpie-routing` (focused) and `npm test` (full). Pilot environment for live checks: `cc-magpie magpie …` once Task 3 lands. Evidence goes under `output/magpie-qa-routing/<date>-v2/`. Every code task is RED → GREEN → refactor → commit.

## Phase 1: Foundation

- [x] **1. Hook spike.** Done 2026-11-27: mechanism B (`--agents`); A rejected by the Agent tool schema. Evidence `task1-hook-spike.json`. Dependencies: none. Size S.
  - Acceptance:
    - In a throwaway `cc-magpie` session, a `PreToolUse` hook on `Agent` that sets `model: "group/qa-sonnet-medium"` makes a benign subagent request arrive at Magpie as `requested_model = group/qa-sonnet-medium`.
    - Record A (hook works) or B (`--agents` works) in `plan-v2.md`.
    - If both fail, stop and return the spec for review.
  - Verify: usage CSV row saved to evidence. Plain `claude` shows no change.
  - Files: scratch only (evidence plus a decision note in `plan-v2.md`).

- [x] **2. Group definitions as data.** Done 2026-11-27 (16 tests). Verified from V1 probes: Bedrock Opus, subscription Opus/Sonnet at medium/high, Sol. Pending: Copilot, Bedrock Sonnet/Haiku, subscription Haiku at low. Dependencies: none. Size S.
  - Acceptance:
    - `groups.mjs` holds the spec's five base pools and three wrappers, each member with an explicit effort and `verified`/`pending`.
    - Tests prove that `codex/` appears only last in the three wrappers, that Copilot appears only as `claude-opus-5.5`, and that every member has an effort.
    - A pure `toMagpieGroupArgs(group, { verifiedOnly })` returns the `magpie group add` argv.
  - Verify: `npx vitest run lib/magpie-routing/tests/groups.test.mjs`.
  - Files: `lib/magpie-routing/groups.mjs`, `lib/magpie-routing/tests/groups.test.mjs`.

- [x] **3. Command router.** Done 2026-11-27: `command-router.mjs`, `pilot-env.mjs`, `cli/commands/magpie.mjs`; V1 flags kept. Dependencies: none. Size M.
  - Acceptance:
    - `cc-magpie` dispatches `routes | groups | gateway | desktop | magpie` to `cli/commands/*.mjs`, and treats anything else as Claude arguments.
    - `--` forces Claude arguments.
    - V1 `--magpie*` flags still work.
    - Unknown subcommand arguments print usage and exit 2.
  - Verify:
    - Existing `tui.test.mjs` cases stay green.
    - New router tests pass.
    - Subprocess smoke test: `node cli/tui.mjs magpie status` exits 0 with the pilot up.
  - Files: `cli/tui.mjs`, `cli/commands/magpie.mjs`, `tests/tui.test.mjs`, `tests/router.test.mjs`.

**Checkpoint A:** `npm test` green. The spike decision is recorded. Review with the user before live pilot changes.

## Phase 2: Groups live

- [x] **4. `groups sync|check`.** Done 2026-11-27: 7 groups live, drift caught and restored, `qa-haiku` waits for a verified member. Evidence `task4-groups-sync.json`. Dependencies: 2, 3. Size M.
  - Acceptance:
    - `sync` runs `magpie group add` per group, base pools before wrappers, with verified members only, and touches no non-`qa-*` group.
    - `check` parses `magpie groups` and exits non-zero naming each drifted group.
    - Replace semantics are confirmed first on a disposable `qa-sync-probe` group, which is then removed.
  - Verify:
    - Unit tests with a fake `spawnSync`.
    - Live: `sync`, then `check` exits 0. A hand edit to one group makes `check` exit 1. A second `sync` restores it.
  - Files: `cli/commands/groups.mjs`, `lib/magpie-routing/group-diff.mjs`, `tests/groups-command.test.mjs`, `tests/group-diff.test.mjs`.

- [x] **5. Probe and verify members.** Done 2026-11-27: Haiku (Bedrock and subscription, low) verified; `qa-haiku` live. Bedrock Sonnet pending (HTTP 429 daily limit), Copilot Opus pending (HTTP 402 monthly quota). Effort proven via `/v1/magpie/route`. Evidence `task5-member-probes.json`. Dependencies: 4. Size S.
  - Acceptance:
    - A probe at the exact effort, run directly against each member, records served model, provider, and effort:
      - Bedrock Sonnet at medium and high
      - Bedrock Haiku at low
      - Claude subscription Opus, Sonnet, and Haiku at their pinned efforts
      - Copilot Opus at medium and high, if quota is available
    - Passing members flip to `verified` in `groups.mjs`; failures stay `pending` with the reason noted.
    - If the subscription sign-in fails, stop for the user.
  - Verify: probe JSON in evidence. `groups sync && groups check` exits 0.
  - Files: `lib/magpie-routing/groups.mjs`, evidence.

**Checkpoint B:** The Opus, Sonnet, and Haiku pools are live in the pilot, `check` is clean, and every verified member has a probe on record.

## Phase 3: Automatic routing and visibility

- [x] **6. Agent routes data.** Done 2026-11-27: six agent routes, tier and main defaults; each route cross-checked against its matrix row and its agent file. Dependencies: 2. Size S.
  - Acceptance:
    - `agent-routes.mjs` holds the spec's six agent routes, the three tier defaults, and the main default.
    - A test proves each agent route's group equals `resolveRoute()` for the matrix row it cites, and that every group named exists in `groups.mjs`.
    - Pure `routeForAgent(name)` returns the group for routed agents, and `null` otherwise.
  - Verify: `npx vitest run lib/magpie-routing/tests/agent-routes.test.mjs`.
  - Files: `lib/magpie-routing/agent-routes.mjs`, `tests/agent-routes.test.mjs`.

- [x] **7. Automatic routing in `cc-magpie`.** Done 2026-11-27: all six routed agents and both tier defaults hit their groups live. Tier defaults ride in the child env because `magpie claude run` overrides settings. Evidence `task7-auto-routing.json`. Dependencies: 1, 3, 5, 6. Size M.
  - Acceptance:
    - The default `cc-magpie` launch injects:
      - the tier defaults (`ANTHROPIC_DEFAULT_{OPUS,SONNET,HAIKU}_MODEL` → groups)
      - the main model `group/qa-sonnet-high`
      - generated `--agents` JSON: each routed `.claude/agents/*.agent.md` with only `model` replaced by its group (Task 1 decision)
    - It no longer borrows the `qa-test-plan draft` route.
  - Verify:
    - Unit tests on the inline settings.
    - A unit test proving the generated `--agents` entry equals the agent file except `model`.
    - Live: dispatch each routed agent with a benign prompt, plus one unrouted `sonnet` agent. The usage CSV shows the expected `requested_model` for each (spec criterion 3).
  - Files: `cli/run.mjs`, `lib/magpie-routing/agent-overrides.mjs`, `tests/run.test.mjs`, `tests/agent-overrides.test.mjs`.

- [x] **8. `/model` from groups.** Done 2026-11-27: one entry per live group, members in fallback order and the agents/tiers using it. Session also pins `ANTHROPIC_DEFAULT_MODEL` (an inherited Haiku value showed in the built-in Default entry). TUI captures `task8-model-menu-{before,after}.txt` (text, not a screenshot). Dependencies: 2. Size S.
  - Acceptance:
    - The picker lists every live `qa-*` group once, labelled `<id> · <summary>`, with members in order and the routes that use it as the description.
    - Groups not in the catalog are hidden.
  - Verify:
    - `picker.test.mjs` rewritten RED then GREEN.
    - A captured TUI `/model` screenshot in evidence.
  - Files: `lib/magpie-routing/picker-policy.mjs`, `tests/picker.test.mjs`.

- [x] **9. `cc-magpie routes`.** Done 2026-11-27: rules, matrix and groups with live/missing and pending marks; `--json` too; works with the gateway down. Output `task9-routes.{txt,json}`. Dependencies: 3, 6. Size S.
  - Acceptance:
    - It prints agent routes, tier defaults, and the matrix, each row as group → members with effort → `live | pending | missing`, where live comes from the catalog.
    - `--json` prints the same structure.
    - The table is rendered by a pure function shared with the drift test.
  - Verify: unit tests on the renderer. Live output saved to evidence.
  - Files: `cli/commands/routes.mjs`, `lib/magpie-routing/routes-table.mjs`, `tests/routes-table.test.mjs`.

**Checkpoint C:** Spec criteria 3–6 hold. `npm test` is green.

## Phase 4: Gateway and Desktop

- [x] **10. `gateway start|stop|status|logs`.** Done 2026-11-27: live cycle passed; restarted gateway keeps Code Mode and the pilot address. The apparent sign-in lapse was the gateway inheriting a host Claude session's env; start now drops it and the subscription serves again with no re-sign-in. Evidence `task10-gateway*.{txt,json}`. Dependencies: 3. Size M.
  - Acceptance:
    - `start` runs the guarded launch detached and logs to `~/.cache/qa-skills-magpie-pilot/gateway.log`. It does nothing if the pilot already answers.
    - `stop` signals only a pilot `serve` on `127.0.0.1:3445`, as reported by `magpie status --json`.
    - `status` reports the listener and the launch agent state.
    - `logs` tails the log.
  - Verify:
    - Unit tests with fakes.
    - Live cycle: `start`, `status`, `stop`, `status`.
    - The regular profile on `3425` is unaffected.
  - Files: `cli/commands/gateway.mjs`, `tests/gateway.test.mjs`.

- [x] **11. `gateway install|uninstall`.** Done 2026-11-27: install starts and serves (clean env, Code Mode kept); a killed launcher came back in ~15s; a forced preflight failure respawned throttled (5 runs in ~75s, exit 2 logged) and recovered after restore; uninstall removed only its plist and job. Not verified: logout/login (needs a real session restart). Evidence `task11-*.txt`. Dependencies: 10. Size M.
  - Acceptance:
    - Pure `renderLaunchAgentPlist({ node, repo, home })` sets the label `com.qa-skills.magpie-pilot`, `RunAtLoad`, `KeepAlive`, `ThrottleInterval`, and log paths.
    - `install` writes the plist to `~/Library/LaunchAgents/` and runs `launchctl bootstrap gui/<uid>`.
    - `uninstall` runs `bootout` and deletes only that plist. Both are idempotent.
  - Verify:
    - Plist snapshot test.
    - Live: `install`; kill the gateway and the listener returns; log out and back in and it returns; force a preflight failure and the log shows it with no tight loop; `uninstall` leaves no plist and `launchctl print` finds no job (spec criterion 7).
  - Files: `cli/commands/gateway.mjs`, `lib/magpie-routing/launch-agent.mjs`, `tests/launch-agent.test.mjs`.

- [x] **12. `desktop groups|direct|status`.** Done 2026-11-27: tiers switch to `qa-opus-high`, `qa-sonnet-high`, `qa-haiku` and back; regular Desktop and `~/.claude` config unchanged; each tier's Desktop model name routed to its group (200). Not verified: a request from the Claude Magpie.app window itself. Left on `direct`. Evidence `task12-desktop*`. Dependencies: 3, 5. Size S.
  - Acceptance:
    - `groups` sets the pilot Desktop tiers to `qa-opus-high`, `qa-sonnet-high`, and `qa-haiku`, and refuses when any target group is not live.
    - `direct` restores the V1 `claude/...` tiers.
    - `status` shows the current tiers.
  - Verify:
    - Unit tests.
    - Live: hash the regular `~/Library/Application Support/Claude/` config before and after; it must match. `groups` then `direct` restores the V1 values. One benign Desktop request per tier shows the group in the usage CSV (spec criterion 8).
  - Files: `cli/commands/desktop.mjs`, `tests/desktop.test.mjs`.

- [x] **12b. `desktop sync`.** Done 2026-11-27: Claude Magpie.app's config folder links `skills`, `agents`, `rules`, `CLAUDE.md` and the shared `plugins/` files to `~/.claude` and gets only `enabledPlugins` and `extraKnownMarketplaces` in its `settings.json`; a second run reports every item ok; a real file at a target is a named conflict (exit 1), never deleted. Live run against the folders synced by hand: all ok, hashes unchanged. Size S.
  - Files: `lib/magpie-routing/desktop-sync.mjs`, `cli/commands/desktop-sync.mjs`, `cli/commands/desktop.mjs`, `tests/desktop-sync.test.mjs`, `tests/desktop-sync-command.test.mjs`.

**Checkpoint D:** Spec criteria 7 and 8 hold.

## Phase 5: Fallback proof and docs

- [x] **13. Fallback fixture.** Done 2026-11-27 with an isolated Magpie and fake upstreams: order, Copilot only in Opus, Codex only after the whole pool, exhaustion with no unlisted model, pinned effort all pass. 400 returns to the client; 401/429/503 fall back; each member is retried up to 5 times; a failed member is skipped for about 60 s across sessions. Evidence `task13-fallback.json`, scripts in `task13-fixture/`. Dependencies: 2. Size M.
  - Acceptance:
    - A loopback fixture (extending V1's synthetic provider test) shows, for each base pool and wrapper:
      - ordered traversal
      - exhaustion with no unlisted model
      - Codex reached only after the whole Claude pool fails
      - `stays=turn` behavior
    - It records what a 4xx request error does.
  - Verify: fixture JSON in evidence. Findings copied into the doc's fallback section.
  - Files: `lib/magpie-routing/tests/fallback-fixture.test.mjs` (or a script under `tests/` if it needs a live pilot), evidence.

- [x] **14. Reference doc and drift test.** Done 2026-11-27: `docs/reference/magpie-routing.md` with generated rules, matrix and groups tables; old README removed and links updated; drift test fails on a doc-only or code-only change. Dependencies: 6, 9, 13. Size M.
  - Acceptance:
    - `docs/reference/magpie-routing.md` holds:
      - the commands
      - the group tables
      - the route rules
      - the effort explanation
      - the fallback rules
      - how to read the usage CSV
    - `docs/2026-11-27-magpie-qa-routing/README.md` is removed. The root `README.md` and `tasks/plan.md` link the new path.
    - A drift test regenerates the tables with `routes-table.mjs` and compares them with marked blocks in the doc.
  - Verify: the drift test passes, and fails when one group member is changed in only one place. Check the links.
  - Files: `docs/reference/magpie-routing.md`, `docs/2026-11-27-magpie-qa-routing/README.md` (deleted), `README.md`, `docs/2026-11-27-magpie-qa-routing/tasks/plan.md`, `lib/magpie-routing/tests/doc-drift.test.mjs`.

- [x] **15. Final verification and rollback.** Done 2026-11-27: every spec criterion checked (outcome table in the V2 spec); rollback to the exact V1 groups rehearsed and the V2 state rebuilt identical with `cc-magpie` commands. Evidence `task15-*.txt`. Dependencies: all. Size S.
  - Acceptance:
    - All ten spec success criteria are checked against evidence.
    - `npm test` is green.
    - The must-not-change list is verified: plain `claude`, the regular Magpie profile, `run.mjs`, the V1 preflight, and the agent files.
    - Rollback is rehearsed:
      - `gateway uninstall`
      - `desktop direct`
      - restore the V1 groups from the captured `magpie groups` output
    - The SPEC delta `Status:` is updated.
  - Verify: verifier subagent run plus `npm test` output in evidence.
  - Files: `SPEC-v2-auto-routing.md`, `SPEC.md` (fold in), evidence.

**Checkpoint E:** Complete and ready for review.
