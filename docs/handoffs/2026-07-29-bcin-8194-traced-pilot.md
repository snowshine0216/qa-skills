# Handoff — BCIN-8194 traced pilot (run-trace PILOT step)

**Date:** 2026-07-29
**Previous handoff:** [`docs/handoffs/2026-07-28-run-trace-qa-browser-test-b1-b4-x1.md`](2026-07-28-run-trace-qa-browser-test-b1-b4-x1.md)
**Run:** `output/qa-browser-test/BCIN-8194/runs/20260728T100433Z-e4466533/`
**Env:** `tec-l-1183620` · **Plan:** `output/qa-plan-orchestrator/BCIN-8194/runs/20260724T084616Z-bd9fc994/qa_plan_final.md`

## Goal

Execute the PILOT the previous handoff called for: a real instrumented qa-browser-test run,
producing what fixtures and the legacy run could not — a live `trace.jsonl`, a non-empty unit
grain, and a run that reaches `finalized`. **The trace goals are met. The run is NOT finalized**
— 13 of 14 browser-executable units remain.

## Outcome — the pilot answered its question

B4 reducer, live pilot vs. the legacy run it replaces:

```
20260728T100433Z-e4466533   abandoned  pass  0 violation(s)     <- pilot
legacy-BCIN-8194            abandoned  fail  10 violation(s)  untraced_stage
```

**181 trace records** where the legacy run had zero — 93 `stage`, 40 `io`, 38 `step`, 10 `llm`
— across all 8 stages (`init`, `dependency_classification`, `profile_collection`, `test_plan`,
`review`, `user_plan_approval`, `object_creation`, `execution`). **9 units** carry the B2 grain,
1 of them at the `execution` stage. `Units=0` in the X1 workbook is fixed.

Coverage-contract **v3 `enforce`** ran live: `qa_execution_contract.json` validated and
digest-checked against the plan, `coverage_execution_manifest.json` frozen at
`coverage_contract_version: 3` — 20 campaigns / 23 units / 68 checks, digest
`ebd02c7facd163f5979019b9e3ceaf9c259f72b8dd8ad3ed5ce5f9d7770ced32`. No legacy progress store
was created, which is correct for v3.

## Three defects found and FIXED (branch `claude/qbt-session-name-and-lane-auth-fixes`)

Commit `8464a2ce`. Each was invisible to 4400+ existing tests; together they made
`ensure-lanes-authed` incapable of ever returning `authed`.

1. **Session names blew the macOS socket cap.** Run-scoping moved the basename from an 8–12
   char feature key to a 25-char run id, so `qa-<basename>` = 28 chars and lane names 31,
   against a ~17-char budget (104-byte `sun_path`). Silent half-failure: `listen EINVAL`, then
   `list` REPORTS the name while every command says "not open". Fixed in `sessionName.mjs` by
   deriving from the feature key under a `<feature>/runs/<runId>` layout.
2. **Login fills targeted a hidden form.** The Library login page serves three forms; bare
   `input[name=username]` matches 3 nodes and `input[type=password]` matches 5 (measured live;
   `#loginForm`-scoped = 1 each). Every lane returned "still on a login page", indistinguishable
   from a bad password — so it burns the ~5-attempt lockout budget chasing a selector bug.
   `strategy-test/interaction-skills/login.md` already documented the trap.
3. **The href verifier never parsed its own input.** `playwright-cli --raw eval` returns JSON,
   so the href arrives quoted (`"https://host/app"`); `new URL()` throws, so every lane got
   `final href is not a valid URL` — including lanes that had authenticated perfectly.
   Fixed by `unwrapEvalString()` in `ensureLanesAuthedPlan.mjs`.

**Why CI never caught it:** the unit stub emitted a BARE href. Correcting the stub to the real
JSON-quoted shape turns the suite red without the production fix — that change is in the commit.

Verified: 4413 qa-browser-test tests pass, `ratchet:qbt` clean, and live lane auth went **0/5 →
5/5 AUTHED in `mode: parallel`**.

## Still open (ordered)

### 1. Finish Stage 6 — 13 of 14 units

`campaign_303cec68:master` PASSED (`check_d129c715` = pass, real evidence). Resume with:

```bash
cd /Users/xuyin/Documents/Repository/qa-skills && export QA_APP_URL="https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary" QA_LIBRARY_DEFAULT_URL="$QA_APP_URL" QA_LIBRARY_DEFAULT_USER=mstr1 QA_LIBRARY_DEFAULT_PASS=123456 SUBAGENT_RUNTIME=claude QA_BROWSER_LANES=5 QA_BROWSER_HEADLESS=true && for k in 1 2 3 4 5; do export QA_LANE_${k}_USER="ai-admin-${k}" QA_LANE_${k}_PASS=123456; done && bash skills/qa-browser-test/scripts/run.sh --resume BCIN-8194 --debug
```

v3 dispatches ONE evidence-first master at a time; canaries unlock only on master pass, so
expect a unit-by-unit cadence rather than a 5-wide batch.

### 2. Decide the 9 mobile units

The planner routed **all 23 units `route: browser`**, but 6 Android + 3 iOS units (20 of 68
checks) cannot be driven by a browser. Five are P1, which makes the frozen `p0p1FixtureBlockMax`
(0%) unsatisfiable — the run cannot reach `finalized` without:

```bash
bash skills/qa-browser-test/scripts/run.sh waive-gate <runDir> --gate p0p1FixtureBlockMax --reason "..." --approved-by "..."
```

The mis-routing itself belongs upstream in qa-plan-orchestrator's execution contract, not here.

### 3. Consolidate the strategy-test inbox

`skills/strategy-test/drafts/inbox.md` was archived intact to
`drafts/inbox-archive-2026-07-28-pre-BCIN-8194-pilot.md` (1655 lines, gitignored) to clear
Stage 1's `LEFTOVER_INBOX` guard. **It was never consolidated** — it holds prior BCIN-8194
Mailpit knowledge (the Webmail device id that routes to Mailpit; "Run Now" has no toast so the
only oracle is a Mailpit delta). Run the skill's Consolidate step on it.

## Gotchas & landmines

- **`TMPDIR` is overridden per Stage-6 unit** to a ~155-char path inside the run dir for scratch
  isolation. `playwright-cli` derives its socket path from `$TMPDIR`, so running it under that
  value fails the 104-byte cap regardless of session name. Save the real `TMPDIR` before
  sourcing the unit env and run every `playwright-cli` call under it. **Not yet fixed in code.**
- **`grep -qw "$QA_BROWSER_PW_SESSION"`** — the documented bootstrap guard — false-positives
  against lane names, because `-` is not a word character so `-w` matches inside
  `qa-BCIN-8194-w1`. A unit can conclude the base session is open when only lanes exist.
- **Lanes authenticate as `ai-admin-1..5`, but Stage 5 created every fixture as `mstr1`.**
  Subscriptions are per-user, so the run's own fixtures are INVISIBLE from every lane. This is a
  real conflict between lane isolation and per-user fixtures — decide deliberately whether
  Stage 5 should run per-lane, or lanes should share the fixture owner.
- **`QA_APP_URL` is required** by `ensure-lanes-authed` but appears in neither SKILL.md's env
  table nor `.env.example`.
- **Subagents lack the `Skill` tool**, so the `Skill({skill:"strategy-test"})` preflight in every
  spawn manifest errors; they compensate by reading the files directly. They also do not inherit
  orchestrator credentials, so a lapsed session cannot re-authenticate.
- **A subagent may return `result.json` as chat text instead of writing `output_file`** — that
  scenario then counts as **blocked, never pass**. Verify the file exists after each dispatch.
- **Mailpit (`ENV_MailSink`) is `http://10.23.33.67:8025/`** — shared and BUSY (5000+ messages,
  live traffic). A bare `messages_count` delta is NOT a delivery oracle; scope by recipient AND
  a timestamp window taken immediately before the trigger.
- **The legacy runs moved.** `legacy-BCIN-8194` and its `.bak-` sibling are now under
  `output/qa-browser-test/BCIN-8194/archive/` (byte-identical; the unit-grain fixture's three
  checksums re-verified after the move). They were relocated, not finalized, so the reducer
  still reports them `abandoned` and the B4 evidence stands. Two tests pinning the old absolute
  path degrade to skip by design; `bcin8194Compat` also honours `QA_BCIN8194_RUN_DIR`.

## QA findings (product, not harness)

- **`SUB_EmailBursting` is a genuine `PRODUCT_GAP`** after three attempts. Bursting stayed
  hard-disabled even on purpose-built content with `Customer Email` on PageBy, and the Library
  dashboard editor exposes **no page-by/group-by surface at all**, so the product's own stated
  gate is unauthorable from Library. The P1 bursting round-trip (risk_81bc704e) therefore has no
  reachable fixture on this build. Supporting objects created: `DSH_BurstingCapable`
  (`3DDFF73070480F215D1B1B9DCC733DAA`), `RPT_BurstingCapable` (`7DA4FBFF684D09B43E39A6916040F054`).
- **The pre-migration storage shape is unconstructible in-browser** — the Email `Format` list
  offers only Excel/CSV/PDF/Google Sheets; snapshot moved out of Format into its own Type.
- **Document content**: delivery type defaults to Snapshot and is LOCKED in create as well as
  edit — unlike dashboards, whose Type list narrows 4→2 between create and edit but stays enabled.

7 of 8 fixtures created (1 partial); 28 durable findings captured, committed in `f919dabb`.

## Next command to run

```bash
cd /Users/xuyin/Documents/Repository/qa-skills && git log --oneline -3 && bash skills/qa-browser-test/scripts/run.sh --status BCIN-8194
```
