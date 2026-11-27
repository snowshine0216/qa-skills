# Spec: T3.7 PBT nightly rotation (the ADR 0060 measurement) — V1

Status: superseded (2026-11-27) by [ADR 0061](../../adr/0061-qa-test-explore-skill.md) and the [qa-test-explore spec](../2026-11-27-qa-test-explore/SPEC.md); approved earlier the same day. Parent: [integration-plan T3.7](../2026-11-25-formal-integration/integration-plan.md),
[ADR 0060](../../adr/0060-property-exploration-lane-unparked.md) "Revisit when". Pilot state:
[handoff](../../handoffs/2026-11-26-formal-pbt-pilot.md), [backtest-results](../2026-11-25-formal-integration/backtest-results.md).

## Objective

Answer ADR 0060's question with data: **does the Bombadil lane find *new* defects at an acceptable cost?** Run an
unattended nightly rotation on the dedicated lane for four weeks. Each night does one exploration run, gates its
unknown violation classes with the replay tool, and records findings, replay rate and live cost where the scorecard
reads them. On day 28 the ledger decides: no new replay-confirmed finding means close the lane (ADR 0059 fallback);
new confirmed findings at an acceptable cost mean write the qa-test-run integration spec.

User: the owner (triage of candidates, the day-28 decision). Nothing is filed or sent to developers automatically
(ADR 0060 decision 3).

### Assumptions (correct now or they stand)

1. **Surfaces in V1: the report editor only.** That means fixtures F1–F8 and F7 (blank report), report-mode and
   grid-mode applications, and the existing spec with generic and model properties. Consumption, prompts and the
   dashboard editor each need their own spec, boundary and (for prompts and dashboards) new lane fixtures. They are
   added as V1.x slices, each with owner approval of the new objects. See Open Questions 1.
2. **One exploration run per night** (10 min) plus automatic replay of at most 2 unknown classes, with a hard
   live-time cap of 90 min per night. The four weeks cost at most about 42 h of live time.
3. **Scheduling: a macOS LaunchAgent on this machine** (the lab host, the lab CA and `.env` are only reachable
   here; a cloud schedule cannot reach them). It runs from this worktree at 02:00 local time. A night the machine
   sleeps through is recorded as missed, never made up twice. See Open Questions 2.
4. **"New" is mechanical, "confirmed" is the gate, "finding" is human.** A violation class is property +
   normalised message. It is *known* when it matches `known-signatures.json`: the 7 BCIN-6386 Will Not Fix
   defects plus noise already classified, such as `noHttpErrorCodes` on the home page's
   `DELETE api/dossierPersonalView` 500s and tool artifacts. An unknown class that passes the 2-of-3 gate
   (`--reduce`, evidence rule) is a **candidate**. The rotation never sets triage. A **new confirmed finding**
   (the ADR's measure) is a candidate the owner triages `real` that is not a known defect.
5. **The four-week clock starts at the first completed night** and the decision is due on day 28.

## Tech Stack

Node 22.13+/23.4+ (ESM), Bombadil 0.8.0, Playwright (Chrome channel), bash, vitest. No new dependencies.

## Commands

```bash
# one night by hand (same entry point the LaunchAgent uses); DRY_RUN=1 plans and checks without logging in
ENV_FILE=/Users/xuyin/Documents/Repository/qa-skills/.env NODE_OPTIONS=--use-system-ca \
  bash docs/plans/2026-11-26-pbt-rotation/rotation/night.sh [--date 2026-11-27] [DRY_RUN=1]
# what tonight would run (pure schedule)
node docs/plans/2026-11-26-pbt-rotation/rotation/schedule.mjs --date 2026-11-27
# weekly digest (also on the scorecard)
node docs/plans/2026-11-26-pbt-rotation/rotation/digest.mjs
# install / remove the nightly job (owner approval, Open Questions 2)
bash docs/plans/2026-11-26-pbt-rotation/rotation/launchd.sh install|uninstall|status
# tests
npx vitest run skills/qa-test-plan/scripts/test/formal skills/harness-scorecard
bash tests/formal_rotation_night.sh
```

## Project Structure

```
skills/qa-test-plan/scripts/lib/formal/rotation*.mjs   pure: schedule, class signatures, known match, night record, digest
skills/qa-test-plan/scripts/test/formal/rotation*.test.mjs
docs/plans/2026-11-26-pbt-rotation/rotation/           I/O edge: night.sh (pre/postflight, run, trace, replay, record),
                                                       known-signatures.json, launchd.sh + plist template, README
skills/harness-scorecard/scripts/lib/readers/formal/rotationRead.mjs   reads the night records (new source kind)
skills/harness-scorecard/ui/...                        weekly rotation view (findings, replay rate, live minutes)
tests/formal_rotation_night.sh                         dry-run test of night.sh (no login)
<main>/output/formal-backtest/rotation/<YYYY-MM-DD>/   per night: run, trace, replays, night.json, safety files
<main>/output/qa-formal/pbt/<stamp>-<target>/summary.json   formal-pbt-run/v1 (the scorecard already reads it)
```

## Code Style

The repo's: pure modules with tests in `test/` folders, I/O only in the runner and readers, `const` and spreads, small
functions with early returns. For example, the schedule is a pure function of the date:

```js
// rotationSchedule.mjs: which fixture, mode and focus a night runs. Pure.
export function nightPlan(date, { start, slots }) {
  const day = daysBetween(start, date);
  if (day < 0) return { skip: 'before the rotation start' };
  return { day, week: Math.floor(day / 7) + 1, ...slots[day % slots.length] };
}
```

## Testing Strategy

- Unit tests (vitest, no mocks) for every pure part: the schedule, class signatures from a trace, the known-signature
  match, the night record and its validator, the digest's weekly figures (findings, replay rate, minutes, missed
  nights), and the stop rule.
- A dry-run test of `night.sh` in `tests/`. Like `formal_integration_pbt_run.sh`, it checks the inputs, the plan, a
  refused start while a STOP file exists, and that no credential is printed.
- Scorecard reader and view tests next to the existing formal reader tests.
- Live: one supervised night (night 0) end to end before the LaunchAgent is installed.

## Boundaries

- **Always:** every ADR 0057/0060 hard rule, automated each night. That means the lane only, the app and fixtures
  only, never Save or Save As, `--allow-url`, one live session at a time, the lane sweep, logout, an inventory diff
  before and after, a `pkill` of the profile root, and a password scan over what the night wrote. If any safety check
  fails, the night writes a `STOP` file and the rotation refuses to start again until a human removes it. Every
  confirmation goes through `--reduce` (the evidence rule).
- **Ask first:** new lane fixtures or surfaces (V1.x), installing or changing the LaunchAgent, raising the nightly
  live cap, and any change to the decision rule.
- **Never:** file Jira issues or notify anyone automatically, set triage, use a hand-set window, put credentials on
  argv or in logs, run against any account other than the lane, or make up a missed night with a second run.

## Success Criteria

1. `schedule.mjs --date d` gives a deterministic slot for every date. Over 14 nights, every V1 fixture × mode slot
   runs at least once.
2. A night produces `night.json` (`formal-rotation-night/v1`). It holds the slot, the run, its violation classes
   marked known or unknown, a replay label for each gated class, the live minutes, the safety results (inventory
   identical, 0 password hits, connections closed) and `status` (`ok`, `missed`, `invalid`, `stopped`). The run
   also writes a `formal-pbt-run/v1` summary.
3. The night stays within its live cap: the replay of a class that would run past it is not started and is recorded as
   `deferred`.
4. A failed safety check writes `STOP` and the next night refuses to run (tested in the dry-run test).
5. The scorecard shows, per rotation week: nights run and missed, runs, unknown classes, candidates (gate CONFIRMED),
   replay rate (classes CONFIRMED / classes gated), owner-triaged new findings, and live minutes.
6. Night 0 is run supervised and completes end to end on the lane with clean safety. The LaunchAgent is installed
   only after owner approval.
7. On day 28, `digest.mjs --decision` prints the ADR 0060 inputs: new confirmed findings, cost per finding, and the
   recommended branch (close, or integration spec). It decides nothing on its own.

## Out of Scope (Deferred)

- Consumption, prompts and dashboard-editor surfaces (V1.x, each needs a spec, a boundary and owner-approved fixtures).
- A replicated ddmin check and a 1-minimal re-gate of candidates (handoff items 2 and 3; useful, but not needed to
  count candidates).
- Joining qa-test-run (ADR 0060 decision 2: only after this measurement).
- A cloud or CI scheduler (the lab host is reachable only from here).
- Automatic triage or Jira filing (ADR 0060 decision 3).

## Open Questions (resolved 2026-11-27)

Owner approved the spec. Resolution: 1) the recommendation stands; consumption joins from week 2 as a V1.1 delta
spec. 2) Still open; it is needed only after night 0 (success criterion 6), and nights are run by hand until then.
3) No ceiling; the digest reports the cost and the owner decides on day 28.


1. **Surfaces:** start week 1 with the report editor only and add consumption (no new objects: the same fixtures in
   Library view) in week 2? Prompts and the dashboard editor need new lane fixtures (owner approval).
   Recommendation: yes. Report editor in week 1, consumption from week 2, prompts and dashboard only if you approve
   the new fixtures.
2. **Schedule:** may I install a LaunchAgent that runs at 02:00 local time every night for four weeks from this
   worktree? Should it add a `pmset` wake, or will the Mac stay awake? Or would you rather run each night by hand?
3. **Acceptable cost** for day 28: is there a ceiling (for example, live hours per new confirmed finding) the
   decision should use? Without one, the digest reports the cost and you decide.
