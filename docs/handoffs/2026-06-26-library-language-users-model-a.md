# Handoff — `library-language-users` refactored to Model A (live-validated)

**Date:** 2026-06-26
**Status:** Code complete, **live-validated end-to-end**, 57/57 unit tests green. **All changes are UNCOMMITTED.** Ready to commit → finish branch → ship.

## What this is

`skills/library-language-users` provisions MicroStrategy Library test users, each set to a specific **base** language. Per entry: (a) ensure the base language exists (add it by LCID via REST if absent), (b) duplicate user `aexpm` → `aexpm_<locale>` (e.g. `aexpm_en-IN`) + set its email, (c) set that user's "My Language" to the base via the Library GUI (agent-browser) and verify by read-back. Deterministic; AI engages only on a browser-step failure.

This session **refactored the skill from Model B (derived "custom" languages) to Model A** (the base language itself) per the user's decision, then fixed every issue surfaced by live runs.

## Don't re-derive — read these first

- **Deep technical findings (authoritative):** project memory `library-language-users-skill.md` (in the agent memory dir). It has the corrected MSTR facts: base/custom detection, cookie-jar/TLS, the **email-is-a-`/addresses`-object** mechanism, the GUI selectors, the option-selection-needs-event-dispatch quirk, and the daemon-reliability hardening. **Read it before touching the browser or user-create code.**
- **Usage + self-heal loop:** `skills/library-language-users/SKILL.md` (updated for Model A).
- **⚠ STALE — describe the abandoned Model B:** `docs/superpowers/specs/2026-06-24-library-language-users-design.md` and `docs/superpowers/plans/2026-06-24-library-language-users.md`. The implemented code supersedes them. Update or annotate them as superseded if they're kept.
- **⚠ STALE:** `docs/handoffs/2026-06-25-library-language-users.md` (pre-refactor). This doc replaces it.

## Live state on the lab env (`tec-l-1265449…`)

Two test users were created/verified this session (creds are lab-only, in the gitignored skill `.env`):
- **`aexpm_en-IN`** → My Language **English (India)**, email `aexpm_en-IN@test.com`.
- **`aexpm_en-AU`** → My Language **English (Australia)**, email `aexpm_en-AU@test.com`.
Base languages `English (India)` (lcid 16393) and `English (Australia)` (lcid 3081) were added to the metadata. (A throwaway custom `English (India) (1)` was created while probing and deleted by the user.)

## Verification already done

- **Unit tests: 57/57** — `npx vitest run skills/library-language-users/` (from the worktree; it has `node_modules`).
- **Live end-to-end via the skill:** `bash skills/library-language-users/scripts/run.sh --languages "English (Australia):3081"` → exit 0, report `My Language = ok`. Idempotent re-run shows base `present` / user `skipped`. Both create-paths (add base, create user+email) and select-from-Default were exercised live.

## Workspace state — READ CAREFULLY

- **Worktree:** `.claude/worktrees/library-language-users` (work is here, not the main checkout).
- **Branch:** `worktree-library-language-users`. Last commit `998b05fc` is the **old Model-B code**. **The entire Model-A refactor is uncommitted** (`git status`: ~24 skill files modified, `scripts/lib/verify.mjs` + `scripts/test/verify.test.mjs` deleted).
- **Do NOT stage these unrelated, pre-existing dirty files** in the skill commit: `package-lock.json`, `skills/fix-script-failure/learnings/*`. They were already dirty at session start.
- `output/` and the skill `.env` are gitignored (lab creds live only in `.env`; never commit them).

## What remains (next session)

1. **Commit the refactor** — only `skills/library-language-users/**` (+ this handoff). Suggested message scope: `refactor(library-language-users): Model A — base-language users with REST cookie/TLS, GUI set+verify`.
2. **Decide on the stale spec/plan** (Model B) — update to Model A, or mark superseded.
3. **Finish the branch** → PR/merge to `origin/main` → ship.
4. *(Optional)* The email-address creation runs only on the user-**create** path (not on idempotent skip). If you want re-runs to backfill emails on already-existing users, extend `ensureUser`.
5. *(Optional)* The best-effort screenshot intermittently stalls (tolerated; verification is the source of truth). The `agent-browser` daemon can flake under rapid scripted commands — `agentBrowser.runCommand` already retries/timeouts/paces; revisit only if runs get flaky.

## Gotchas for the next agent

- **Browser interaction is non-obvious** (all in memory): use `data-feature-id` CSS, NOT `find role` (Playwright `getByRole` misses MSTR's custom widgets); the My-Language **option** must be selected by dispatching a real mouse-event sequence (`buildSelectOptionJs`), not a click; the account menu open and the dropdown options are **polled/waited** because the home/dropdown hydrate lazily.
- **Email is a `/addresses` object**, set via `createUserEmailAddress` after `createUser` — it is NOT a create-body field and can't be patched in later. Verification of "did the email set" must `GET /api/users/{id}` (or `/addresses`).
- **`/api/users` search returns a bare array OR `{users:[…]}`** depending on the call — handle both (rest.mjs does; ad-hoc probes that assume `.users` silently read empty).
- Run needs the gitignored skill `.env` with `LIB_INSECURE_TLS=1` (lab self-signed cert) — a fresh worktree won't have it.

## Suggested skills for the next session

- **`superpowers:finishing-a-development-branch`** — to commit + integrate (then `ship`).
- **`superpowers:verification-before-completion`** — re-run the test + a live `run.sh` and confirm output before claiming done.
- **`superpowers:test-driven-development`** — for any further changes (the whole refactor was built this way; keep it).
- **`strategy-knowledge`** — query first for any further Library/GUI selector questions; record new findings back.
