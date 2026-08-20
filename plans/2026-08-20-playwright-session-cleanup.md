# Plan: Stop leftover playwright-cli browsers after a test run

## Context (required)

BCVE-10019 repro is paused. After that headed run, `playwright-cli list` still shows an **open** session and a live Chrome:

- session `cda-BCVE-10019` (`status: open`, headed, in-memory profile)
- daemon pid 68495 (`cliDaemon.js cda-BCVE-10019 --headed`)
- Chrome pid 68504 launched with Playwright flags (`--disable-field-trial-config --disable-background-networking`)

This is the same leftover that shows up after other playwright-driven work. It is not one bug. Three independent leaks add up to “a browser is still sitting there.”

### Leak 1 — agent skills open and never close

`customer-defect-analysis` tells the agent to `open --headed` and keep the session for inspect (`references/reproduce.md`). It never tells the agent to `close` after repro stop, publish, or decline. The Grok `playwright` skill’s core workflow also ends after snapshot/interact — no close step (`~/.agents/skills/playwright/SKILL.md`). strategy-test `named-session.md` puts cleanup on the qa-browser-test orchestrator only; a standalone CDA / locale / ad-hoc run has no orchestrator.

The session from this conversation is that leak, live.

### Leak 2 — qa-browser-test closes only the base session

`closeSharedSession` (`skills/qa-browser-test/scripts/lib/browser-session/sharedSession.mjs:20-23`) runs:

```js
spawn('playwright-cli', [`-s=${sessionName}`, 'close'], { stdio: 'ignore' })
```

`sessionName` is `deriveSessionName(runDir)` → `qa-<feature>`. Parallel lanes are `qa-<feature>-w1..wN` (`deriveLaneSessionName`). Stage 9 / `runFinalReport` calls `closeOnceIfNeeded` (`finalReportStage.mjs:110,127`), which closes the **base** name once and stamps `pw_session_closed_at`. Lane sessions are not in that list.

`closeAndVerifyGone` exists only for timeout recovery of **one** lane (`laneRecovery.mjs`). End-of-run cleanup does not call it for every lane.

This conversation started with five leftover open lanes (`qa-BCED-5250-w1` … `w5`, headed:false). They are the lane-close gap.

### Leak 3 — “gone” is checked against a fake list format

`classifyVerifyGone` (`laneRecovery.mjs:8-14`) splits `playwright-cli list` stdout on whitespace and looks for an exact token equal to the session name. Tests feed it `'qa-r-w1\nqa-r-w2\n'` (`laneRecovery.test.mjs:5-18`). Live list output is:

```text
- cda-BCVE-10019:
  - status: open
```

After `\s+` split the name token is `cda-BCVE-10019:` (trailing colon). `includes('cda-BCVE-10019')` is false, so a still-open session is classified **gone**. Session bootstrap already parses the colon (`sessionBootstrap.mjs:75`, awk in `named-session.md`). Recovery does not.

`closeSharedSession` also swallows stdio and does not call `list` at all, so a failed close is only a silent-failure trace.

### Not the leak (but looks like one)

`playwright-cli list` keeps rows with `status: closed` (`knowledge-inventory`, `qa-ux`, …). Those are registry entries, not live Chrome. Do not treat them as the bug. Optional later: `delete-data` to prune the registry.

Over-budget session names (`named-session.md`, `assertSessionNameFits`) still launch Chrome whose socket never binds; retries leak more windows. Opening is already refused in qa-browser-test; agent skills still need the ≤17-char rule (CDA already has it).

## Decisions likely to change (required)

| Decision | Chosen | Alternative | Reversal cost |
|---|---|---|---|
| Where the list-parser / close-and-verify lives | New `lib/playwright-session/` (parse + close + verify). qa-browser-test and CDA both import it. | Keep helpers only under `skills/qa-browser-test/` and copy snippets into CDA | Moving later is a rename + import rewrite; leaving copies means CDA keeps leaking |
| What “close this run” means | Close every **run-owned** session: base `qa-<feature>` **and** `qa-<feature>-w1..wN` that `list` reports `status: open`. Never `close-all` / `kill-all` (other features may be live). | `playwright-cli close-all` | Low to switch; high blast radius if we ship `close-all` first |
| When CDA may close | After the skill’s terminal stop: human declined, publish done, or operator says stop **and** inspect is not next. Not at the stage-1 confirm gate (inspect needs the same session). | Close at every CDA stage end | Re-login cost if we close too early; leftover Chrome if we never close |
| Gone-oracle | Parse real `playwright-cli list` rows (`- <name>:` + following `status:`). Open ⇒ not gone. Closed/absent ⇒ gone for process cleanup. | Keep whitespace `includes()` | Tests already encode the fake format; fixing the parser is the point of Stage 1 |
| Headed `channel: chrome` | Stage 1 measures whether `close` kills the Chrome pid. If the daemon dies and Chrome stays, Stage 1 adds a pid-scoped follow-up kill **of that session’s Chrome only**, never `pkill Chrome`. | Assume `close` is enough | Measuring first avoids killing the operator’s daily Chrome (pid 1767 vs Playwright’s 68504) |

## Assumptions & open questions (required)

- Assumed: the operator wants leftover **live** browsers gone, not a wipe of `status: closed` registry rows.
- Assumed: concurrent qa-browser-test / CDA sessions on the same machine must survive another run’s cleanup (named close only).
- Open: after `playwright-cli -s=<name> close` on a headed `launchOptions.channel='chrome'` session, is Chrome pid 68504 gone? Stage 1 records that before any pid-kill code.
- Open: should locale-test / qa-browser-test unit prompts also gain an explicit “do not close mid-unit” + orchestrator-owned close (already the qa-browser-test contract), or only CDA/playwright agent epilogues? Default: orchestrator-owned for qa-browser-test; agent-owned only for skills with no orchestrator.

## Out of scope (required)

- Killing the operator’s personal Chrome or using `playwright-cli kill-all` / `close-all` as the default cleanup.
- Changing session-name length policy (already enforced in qa-browser-test).
- Pruning `status: closed` registry rows (`delete-data`) unless Stage 1 shows they relaunch Chrome.
- Continuing BCVE-10019 inspect / Jira draft.

---

## Stages (required for multi-stage work)

**Integration branch:** `fix/playwright-session-cleanup` — long-lived; worktree survives every stage.
Stage sub-branches are `fix/playwright-session-cleanup-s1`, `-s2`, `-s3`.

### Stage 1 — Parse real list output and prove close

**Milestone:** Given a captured live `playwright-cli list` blob, `parseSessionList` returns `{name, status}` rows, and `classifyVerifyGone` reports **not gone** for an `status: open` row whose name carries a trailing colon. A headed named session that we open then `close` is absent from `list` as `status: open` (and we have written down whether its Chrome pid died).

**Branch:** `fix/playwright-session-cleanup-s1`

**Files touched:**
- `lib/playwright-session/parseSessionList.mjs` (new)
- `lib/playwright-session/tests/parseSessionList.test.mjs` (new)
- `skills/qa-browser-test/scripts/lib/browser-session/laneRecovery.mjs` (delegate classify to the parser)
- `skills/qa-browser-test/scripts/test/browser-session/laneRecovery.test.mjs` (real list fixture)
- `lib/playwright-session/tests/fixtures/list-open-cda.txt` (captured from this machine)

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Parser + gone-oracle against real list text | `npx vitest run lib/playwright-session/tests/parseSessionList.test.mjs skills/qa-browser-test/scripts/test/browser-session/laneRecovery.test.mjs` | exit 0 |
| A2 | Open-colon fixture is not classified gone | same command; assertion `classifyVerifyGone({ session: 'cda-BCVE-10019', listStdout: fixture })` | `{ gone: false, reason: 'session_still_listed' }` |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | Headed close vs Chrome pid | Script: open `-s=cda-closeprobe` headed chrome-channel, record daemon+Chrome pids, `close`, `list`, `ps` | `list` has no `cda-closeprobe` with `status: open`; write whether Chrome pid is gone | `output/playwright-session-cleanup/s1/close-probe.md` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Real `list` open row is not classified gone | A1, A2 |
| `close` removes the session from open list | E1 |
| Chrome pid fate is recorded, not guessed | E1 |

### Stage 2 — qa-browser-test closes every run-owned session

**Milestone:** `closeSharedSession(runDir)` issues `playwright-cli -s=<name> close` for the base session **and** every `qa-<feature>-w<k>` that `parseSessionList` marks `status: open`, then `list` reports none of those names open. `pw_session_closed_at` is still set once.

**Branch:** `fix/playwright-session-cleanup-s2`

**Files touched:**
- `lib/playwright-session/closeOwnedSessions.mjs` (new; injectable exec)
- `lib/playwright-session/tests/closeOwnedSessions.test.mjs` (new)
- `skills/qa-browser-test/scripts/lib/browser-session/sharedSession.mjs`
- `skills/qa-browser-test/scripts/test/runStage.session.test.mjs`
- `skills/qa-browser-test/SKILL.md` (cleanup paragraph: base + lanes, never `close-all`)
- `skills/strategy-test/interaction-skills/named-session.md` (same)

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | Close helper enumerates base + open lanes | `npx vitest run lib/playwright-session/tests/closeOwnedSessions.test.mjs skills/qa-browser-test/scripts/test/runStage.session.test.mjs` | exit 0; fake exec received `close` for `qa-feat` and `qa-feat-w1`…`w5`, not `close-all` |
| A2 | Existing silent-failure close tests still pass | `npx vitest run skills/qa-browser-test/scripts/test/trace/silentFailure.test.mjs` | exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | SKILL.md cleanup contract | Open the updated Cleanup paragraph | It names lane suffixes and forbids `close-all` while other features are live | `output/playwright-session-cleanup/s2/skill-cleanup.md` (quoted paragraph) |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| Base and open lanes are closed by name | A1 |
| `close-all` / `kill-all` are not used | A1, E1 |
| Failed close still does not throw | A2 |

### Stage 3 — Agent skills close when the workflow is done

**Milestone:** CDA, strategy-test named-session, and the repo `playwright-cli` skill each have a **close epilogue** that runs `playwright-cli -s=<session> close` then `list`, and a test or skill-content assertion that the epilogue exists. CDA does **not** close at the stage-1 confirm gate.

**Branch:** `fix/playwright-session-cleanup-s3`

**Files touched:**
- `skills/customer-defect-analysis/SKILL.md`
- `skills/customer-defect-analysis/references/reproduce.md`
- `skills/strategy-test/interaction-skills/named-session.md`
- `skills/playwright-cli/SKILL.md`
- `skills/customer-defect-analysis/scripts/test/` (skill-content grep for the close epilogue, same pattern as `skillMdContent.test.mjs`)

**Verification — automated (blocking)**

| # | Check | Command | Pass criterion |
|---|---|---|---|
| A1 | CDA skill contains close epilogue and forbids close at confirm-gate | `npx vitest run skills/customer-defect-analysis/scripts/test/skill-close-epilogue.test.mjs` (new) | exit 0; file text includes `playwright-cli -s=` + `close` after publish/stop, and does not instruct close immediately after `repro.md` confirm |
| A2 | playwright-cli + named-session mention named close | same test file or sibling content tests | exit 0 |

**Verification — eyeball (human, evidence pre-captured)**

| # | What to look at | How to get there | What "good" looks like | Evidence artifact |
|---|---|---|---|---|
| E1 | CDA stop after this leftover session | Follow the new epilogue on `cda-BCVE-10019` (or a throwaway `cda-closeprobe`) | `list` shows no `status: open` for that name; headed window gone | `output/playwright-session-cleanup/s3/cda-epilogue-list.txt` |

**Coverage map**

| Milestone claim | Proven by |
|---|---|
| CDA closes after terminal stop, not at confirm | A1, E1 |
| Standalone playwright/strategy-test docs tell the agent to close by name | A2 |

---

After Stage 1, if E1 shows Chrome pid surviving `close`, add a **pid-scoped** follow-up in `closeOwnedSessions` (read child pids of the cliDaemon for that session name only). Do not `pkill -f Chrome`. That follow-up is still Stage 1 scope if discovered there; otherwise a Stage 1b on the same integration branch.
