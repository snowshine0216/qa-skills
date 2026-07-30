# Plan — `screenshotBlock()` stops promising what it cannot deliver

Closes the two filed-not-done items from
`docs/handoffs/2026-07-30-qbt-instrumentation-and-verification.md`. Both are about the same
prompt block, and the baseline probe collapsed them into one defect.

## What the baseline probe measured (before any change)

One real `qa-scenario-executor`, dispatched with a prompt from the current
`buildScenarioPrompt` (login-page scenario, unauthenticated — `QA_LIBRARY_DEFAULT_PASS` is
still not set on this machine). Verified on disk afterwards, not taken on the agent's word.

- **The injected env vars were ABSENT, not merely non-persistent.** `printenv
  QA_BROWSER_SCREENSHOT_DIR` and `printenv QA_BROWSER_PW_SESSION` both printed nothing and
  exited 1 — on the executor's **first** Bash call and again on a **separate later** one.
  The filed item guessed a persistence artifact; the truth is there is no value to persist.
- **The manifest's `env` block has no channel to a Claude-dispatched subagent.**
  `buildScenarioManifest` puts the real absolute path in `requests[].openclaw.env`, but
  SKILL.md's dispatch contract is "forward `task` verbatim" and the Agent tool takes no env.
  So a manifest dispatch and a hand dispatch deliver **exactly the same bytes** — the
  difference the handoff hoped for does not exist under `SUBAGENT_RUNTIME=claude`. Under
  `copilot`, `runSubagent({env})` is the channel and the block presumably arrives; that is
  not verifiable from this machine and is not claimed.
- **`cd "$QA_BROWSER_SCREENSHOT_DIR"` is a silent no-op when the var is unset.** Verbatim:
  `cd_exit=0`, `pwd_after=<worktree root>`. `cd ""` succeeds and does not move. The one
  instruction added to stop screenshots escaping to the repo root silently leaves the shell
  *at* the repo root.
- **The absolute path DID work here** — no sandbox error — because the session was opened
  from the worktree that owns the output tree. That is the normal case the filed item
  already conceded. It is the abnormal case (run dir outside the session opener's cwd) that
  breaks, and nothing in the probe contradicts the filed report.
- Everything landed correctly anyway: 2 PNGs in `scenarios/probe-01/screenshots/`, no
  strays at the worktree root, `status: pass`, 5 `verification[]` entries. The executor got
  there by **hardcoding the absolute path derived from the run dir in the prompt** — i.e.
  by ignoring the block and using what `scenarioOutputBlock` already prints.

## Decision on item 1: stop promising

"Widen the sandbox for a declared run dir" is not an option we hold. `playwright-cli` is a
third-party CLI, and its allowed roots derive from **the cwd of the process that OPENED the
session** — not the repo root, not anything qa-browser-test can declare
(`skills/strategy-test/interaction-skills/screenshots.md` records this, measured on run
`20260728T100433Z-e4466533`). The repo-root framing in the inbox is the common case of that
rule, not the rule. So the block stops promising an arbitrary absolute path works, and
teaches the loud failure and a recipe that does not lean on the audit sweep.

## Decision on item 2: a change, not a note

The probe rules out the probe-artifact hypothesis. `screenshotBlock()` stops naming an env
var at all and renders the **literal absolute directory**, derived exactly as
`scenarioOutputBlock` already derives it (`outputDir` + the run-relative citation prefix),
so the two blocks are byte-equal by construction — the same technique PR #532 used to kill
the phantom `<runDir>/screenshots/<scenarioId>/`. The `cd` recipe goes away entirely: with
a literal absolute path there are no relative filenames to contain, and the `cd` was only
ever there to contain them.

## Changes

1. `skills/qa-browser-test/scripts/lib/scenario-execution/unitPromptBlocks.mjs` —
   `screenshotBlock(screenshotsDir)` takes the absolute directory, renders it literally,
   drops the `cd` recipe, and replaces "pass the full absolute path to every call" with:
   the absolute path is the first thing to try; `--filename` is sandboxed to the session
   opener's roots; when it refuses, the error is loud and names the roots — never mask it —
   stage into one of them and `mv` the file yourself, in the same Bash call. Keep the "do
   NOT rely on the audit" sentence and give it a reason it did not have: the sweep only
   collects strays from the run-dir root and the repo root, and it **renumbers** what it
   moves (`nextSequence`), so a rescued file no longer carries the name you cited.
2. `.../scenario-execution/scenarioRunner.mjs` — pass `${outputDir}/${prefix}`, the same two
   values already handed to `scenarioOutputBlock`.
3. `.../object-provisioning/objectCreatorBuilder.mjs` — both call sites pass
   `unitScreenshotsDir(containerDir)`, which is what their own manifests pin.
4. `skills/qa-browser-test/scripts/test/scenario-execution/unitPromptBlocks.test.mjs` —
   TDD: the block contains the literal dir, contains no `$QA_BROWSER_SCREENSHOT_DIR`, no
   bare `cd`, and names the sandbox failure. Plus a test pinning the block's directory
   byte-equal to `scenarioOutputBlock`'s.
5. `skills/qa-browser-test/SKILL.md` — the Prevention line at §"Screenshots land at the repo
   root" describes the `cd` that no longer exists.
6. `skills/strategy-test/interaction-skills/screenshots.md` — its `--filename` section says
   "under qa-browser-test that root is the run directory" (false — it is the session
   opener's cwd) and "no `mv` step" (now wrong). Correct both.
7. `drafts/inbox.md`, `CHANGELOG.md`, the handoff.

## Ratchets

`unitPromptBlocks.mjs` is at 164/200 and the new block is longer than the old. If the module
crosses 200 or the function crosses 50, the block moves to its own
`screenshotLocation.mjs` and both consumers import from there (physical home, no facade
re-export). Both ratchet scopes run before the PR either way.

Correction made during implementation: an early reading of "the qbt baseline is empty" came
from opening `test-support/qpo-ratchet/baseline.json` for a qbt question. The qbt scope's
baseline is `test-support/qbt-ratchet/baseline.json` and holds 42 modules and 34 functions —
including `scenarioRunner.mjs` at 592 and `buildScenarioPrompt` at 54, both of which this
change had to respect.

## Decisions likely to change

- **Canonical vs attempt screenshots dir.** In parallel mode the manifest's env pins
  `attempts/<gen>/screenshots` while the prompt's citation contract and Output section
  already name canonical `scenarios/<id>/screenshots`. Rendering canonical literally makes
  the prompt self-consistent and matches where `auditScreenshots` sweeps — but it is a
  behavior change for a copilot-runtime parallel run, where the env var currently wins.
  Recorded as a deviation rather than silently absorbed.
- **The `mv` fallback could instead be a `run-code` + `saveAs` recipe**, which
  `interaction-skills/downloads.md` records as able to write outside the sandbox. Rejected
  for now as heavier than the failure deserves; revisit if the jail bites often.

## Out of scope, filed not fixed

`QA_BROWSER_PW_SESSION` is absent for the same reason and is worse: `buildSessionBootstrapBlock`
opens with `: "${QA_BROWSER_PW_SESSION:?…}"`, which aborts the unit before any browser action.
Same defect class, same one-line fix shape (render the literal, `deriveSessionName(runDir)` is
already pure), but it is a different block, needs its own live-session verification, and is
not one of the two filed items.
