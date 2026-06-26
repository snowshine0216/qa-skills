# Handoff — `library-language-users` skill

**Date:** 2026-06-25
**Status:** Code complete, reviewed, unit-tested. **Paused before live validation (Task 13).** User asked to stop and continue later.

## What this is

A new qa-skills skill that idempotently provisions MicroStrategy Library test users, each set to a distinct custom language. Per base language in a config list: (a) create a custom language via REST, (b) duplicate user `aexpm` → `aexpm_<abbr>` via REST, (c) set that user's "My Language" via the Library browser GUI (`agent-browser`). Deterministic; AI engages only on a browser-step failure.

## Don't re-derive — read these first

- **Design spec:** `docs/superpowers/specs/2026-06-24-library-language-users-design.md` (includes a verified-API-facts appendix)
- **Implementation plan:** `docs/superpowers/plans/2026-06-24-library-language-users.md` (13 TDD tasks; **Task 13 = the remaining live validation**, with exact steps)
- **Skill usage + self-heal loop:** `skills/library-language-users/SKILL.md`
- **Project memory:** `library-language-users-skill.md` (in this repo's agent memory dir)

## Workspace state

- **Worktree:** `.claude/worktrees/library-language-users` — **work is here, not in the main checkout.**
- **Branch:** `worktree-library-language-users` — **14 commits, NOT pushed, NOT merged.** Base = `origin/main`.
- **Nothing was created in the lab environment.** No live run has happened.
- Created via the native `EnterWorktree` tool (harness-managed). To resume in the worktree, the session needs to be in that directory; if a fresh session starts in the main checkout, `cd` into the worktree path above (it is a registered git worktree).

## Verification status (already done)

- Skill unit tests: **45/45 green** — `npx vitest run skills/library-language-users/`
- Full repo suite: 5468 pass / 2 fail — the 2 failures are **pre-existing** `qa-plan-orchestrator` xmindmark tests (environment/tooling, unrelated); this skill adds **zero** new failures.
- Final code review passed; its 2 Important findings were fixed in commit `998b05fc` (total `verifyLanguageSet` using the admin token; per-entry REST errors become recorded rows instead of aborting the run).

## What remains — Task 13 (live validation)

This is the only outstanding work. It has real side effects (creates a custom language + a user in the lab MSTR env), so confirm with the user before running. Exact steps are in the plan's Task 13; summary:

1. Create the gitignored env file: `cp skills/library-language-users/.env.example skills/library-language-users/.env`. It points at the lab host with admin creds and `NEW_USER_PASS` (see `.env.example`; treat creds as lab-only, do not commit `.env`). ⚠ A worktree is a clean checkout — the `.env` does not exist yet here.
2. **Confirm the real "My Language" selectors** in `skills/library-language-users/scripts/lib/selectors.mjs` — the `preferences*/myLanguageLabel/saveButton/savedToast` values are placeholders. Knowledge-first: run `bash skills/strategy-knowledge/scripts/run.sh retrieve --query "My Language user preference Library"`, then verify against the live Library preferences UI (log in as admin). Record findings back to `strategy-knowledge`.
3. Live run for one base first: `bash skills/library-language-users/scripts/run.sh --languages "Chinese (Simplified)"`. (A base with **no** existing custom exercises the create path; "Japanese" already has a custom in this env, so it exercises the skip path.) Use `LIB_HEADED=1` to watch.
4. Read `output/library-language-users/<run-id>/report.md`. Rows show `My Language = ok|check|fail`.
5. Re-run the same command to prove idempotency (expect `language: skipped`, `user: skipped`).
6. If `verifyLanguageSet` confirms which field the GUI actually writes (`user.languageId` vs the `locale` preference), tighten it and drop the unused branch.

## Gotchas / context for the next agent

- `agent-browser` **is installed** (v0.26.0) and the lab env REST API was reachable during development.
- `run.mjs` exit codes: **0** done, **1** config/pre-loop REST error, **2** a browser step failed (leaves the browser daemon alive for the `library-lang-failure-analyst` agent; see SKILL.md self-heal loop).
- The skill is self-contained under `skills/library-language-users/`; no shared `lib/` or manifest edits were needed.
- Repo conventions live in `CLAUDE.md` (FP: pure logic vs I/O at edges, ESM, native `fetch`, TDD, tests in `scripts/test/`). The skill follows them.

## Suggested skills for the next session

- **`superpowers:executing-plans`** or **`superpowers:subagent-driven-development`** — to finish Task 13 against the plan (the controller already used subagent-driven-development for Tasks 1–12).
- **`strategy-knowledge`** — query first for any Library "My Language" / selector specifics (knowledge-first requirement).
- **`strategy-test`** — Library browser interaction patterns / selectors if knowledge is silent.
- **`superpowers:verification-before-completion`** — before claiming the live run passed, run the commands and confirm output.
- **`superpowers:finishing-a-development-branch`** — once live validation passes, to merge / open a PR (then `ship`).
