# Spec: Skill freshness and knowledge contribution (V1)

Status: approved 2026-12-01; implemented on `feat/skill-freshness` (ADR 0062).

Owner decisions (2026-12-01):
1. Deliver prompts through **hooks for Claude Code, Codex and Copilot**.
2. Upgrade **prompts are based on commits** (local `HEAD` behind `origin/main`). **Blocking is explicit**: a
   hand-raised `MIN_VERSION`. `VERSION` stays a manual release label.
3. Pending knowledge leads to a **prompt, then a PR**, and the owner is **notified as a GitHub reviewer**
   (option A, with no Teams or Feishu message).
4. **Remove `skills/qa-skills-upgrade/`** once the hooks have replaced it.

## Problem (observed 2026-12-01)

- `bin/qa-skills-update-check` compares `VERSION`. The last bump was v1.21.0 on 2026-11-04, and about 150 PRs
  have merged since, so no user has been asked to upgrade for about a month.
- 19 of the 36 skills never run the check (for example `qa-test-plan`, `qa-test-run`, `strategy-test`).
- The prompt is text in a `SKILL.md` ("BLOCKING REQUIREMENT"), and the model can skip it.
- The check exits silently when `gh` is missing or not logged in.
- Under the main checkout, `collect`/`compile` write to `knowledge/`, but nothing sends those changes back
  upstream.

## Objective

When a user of any of the three runtimes starts a session or sends a prompt:
- if their install is behind `origin/main`, they are asked to run `qa-skills update`;
- if it is below `MIN_VERSION`, every skill `run.sh` refuses to run until they upgrade;
- if `knowledge/` holds unshared changes, they are asked to contribute them, and on "yes" a PR is opened
  with the owner as reviewer.

## Design

### Shared checks (one implementation, three runtimes)

| Script | Output (stdout, one line or nothing) | Exit |
|---|---|---|
| `bin/qa-skills-update-check` | `UPGRADE_AVAILABLE <local-sha> <remote-sha> <n-commits>` / `UPDATE_CHECK_FAILED <reason>` | always 0 |
| `bin/qa-skills-knowledge-check` | `KNOWLEDGE_PENDING <n-files>` | always 0 |
| `lib/freshness/minVersionGate.sh` | message on stderr when local `VERSION` < `MIN_VERSION` | 3 when blocked |

- Upgrade detection: `git ls-remote origin refs/heads/main` vs `git rev-parse HEAD` in the install root,
  with `git merge-base --is-ancestor` so a local checkout that is *ahead* does not prompt. A 1-hour cache is
  kept for up-to-date results only.
- Knowledge detection: `git status --porcelain -- knowledge/` in the main repo root (`mainRoot.sh`), minus
  the gitignored derived files.
- "Skip for today": `qa-skills snooze [upgrade|knowledge]` writes a dated marker under `$QA_SKILLS_HOME`.
  Snoozing never bypasses `MIN_VERSION`.

### Hook adapters (thin, no logic)

`bin/qa-skills-hook <event>` runs both checks and prints the instruction text each runtime expects (an
additional-context JSON for Claude Code and Codex, plain stdout for Copilot). Files:

| Runtime | Config | Events |
|---|---|---|
| Claude Code | `~/.claude/settings.json` (merged by `setup` / `qa-skills link`) | `SessionStart`, `UserPromptSubmit` |
| Codex | `~/.codex/hooks.json` (only when `~/.codex` exists; one-time trust prompt) | `SessionStart`, `UserPromptSubmit` |
| Copilot | `~/.copilot/hooks/qa-skills.json` | `sessionStart` (Copilot drops `userPromptSubmitted` output) |

Schemas checked 2026-12-01 against code.claude.com/docs/en/hooks, developers.openai.com/codex/hooks and
docs.github.com/en/copilot/reference/hooks-configuration. Hooks are installed user-level only (not
committed into this repo's `.claude/settings.json`), so a checkout never shows the notice twice.

### Knowledge contribution

New verb `strategy-knowledge contribute [--dry-run]`:
1. Lists pending `knowledge/` files; exits 0 with "nothing to contribute" if none.
2. Runs the existing `sourceSecrets` scan on every file; on any hit, refuses (exit 1), names the file
   and pattern, and writes nothing.
3. Creates branch `knowledge/<git-user>-<YYYYMMDD-HHMM>` from `origin/main` in a temp worktree, copies
   only those files, commits, pushes, and runs
   `gh pr create --reviewer <owner> --label knowledge`. The reviewer comes from
   `skills/strategy-knowledge/config/knowledge-contribute.json` (`{"reviewers": ["xuyin_mstr"]}`), not hardcoded.
4. Prints the PR URL. The user's main checkout is left untouched (no stash, no branch switch).

`qa-skills update` first runs the knowledge check and, if files are pending, asks whether to run
`contribute` before pulling.

### Removal of `skills/qa-skills-upgrade/`

After Tasks 1–5 are green: delete the skill, remove the `qa-skills-update-check` preamble lines and
the "BLOCKING REQUIREMENT … qa-skills-upgrade" line from the 17 `SKILL.md` files (keep the telemetry
timestamp line), stop `scripts/inject-telemetry-blocks.sh` injecting them, and drop the entry in
`lib/tests/linkedSkillHumanInvocation.test.mjs`. `tests/qa-skills-upgrade-flow.sh` stays (it tests
`qa-skills update`).

## Non-goals

- Auto-bumping `VERSION` or auto-running `qa-skills update` without the user's consent.
- Teams/Feishu notification (option B, declined).
- Auto-merging knowledge PRs; review and `promote` stay human.

## Acceptance criteria

1. Local `HEAD` behind `origin/main`: the hook prints `UPGRADE_AVAILABLE` with the commit count, in all three
   runtimes' formats.
2. Local `HEAD` equal to or ahead of `origin/main`: no output.
3. `gh`/network failure: `UPDATE_CHECK_FAILED` is printed once per hour, and the session is never blocked.
4. `VERSION` < `MIN_VERSION`: each of the 19 `run.sh` exits 3 with the upgrade command before doing work;
   equal or greater: no change in behavior.
5. Pending knowledge files: the hook prints `KNOWLEDGE_PENDING n`; when there are none, it prints nothing.
6. `contribute`: a file containing a secret makes it refuse and write nothing; with clean files it opens a PR
   whose reviewer is the configured owner, and the main checkout's `git status` is unchanged.
7. After removal, `grep -r qa-skills-upgrade skills/ scripts/ lib/` finds nothing, and the full `npm test` passes.

## Risks

- Codex hooks are behind a feature flag and users can turn hooks off; the `MIN_VERSION` gate is the
  backstop that still applies when hooks are off.
- Running the hook on every prompt costs one cached file read; the network is used at most once an hour.
- Pushing the contribution branch needs push access to `xuyin_mstr/qa-skills`; without it the verb says so
  and prints the fork-based `gh pr create` alternative.
