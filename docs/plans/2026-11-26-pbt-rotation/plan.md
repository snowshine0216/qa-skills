# Plan: T3.7 PBT nightly rotation (V1)

Spec: [SPEC.md](SPEC.md) (approved 2026-11-27). Tasks: [todo.md](todo.md).

## Approach

Pure logic first, in `skills/qa-test-plan/scripts/lib/formal/rotation*.mjs`, tested offline against the round 1–5
traces already on disk. Then one thin I/O edge (`rotation/night.sh` and small `.mjs` steps) that only composes the
tools that exist: `run.sh`, `bombadil trace`, `replay-window.mjs --reduce`, `pbt-summary.mjs`,
`close-lane-sessions.mjs`, `lane-fixture.mjs inventory`. Nothing new touches the lane except through them.
The night never decides anything a human owns: triage stays `untriaged`, nothing is filed.

## Components and order

```
T1 schedule ─┐
T2 classes ──┼─→ T4 night.sh (dry run) ─→ T5 digest ─→ T6 scorecard view ─→ T7 night 0 (live) ─→ T8 launchd (owner)
T3 record ───┘
```

- T1, T2 and T3 are independent pure modules and can be built in parallel (one implementer each, separate files).
- T4 composes them; T5 and T6 read only `night.json`, so they depend on T3's schema, not on T4's I/O.
- T7 is the first live step. T8 installs nothing until the owner answers Open Question 2.
- V1.1 (consumption, week 2) is a separate delta spec, written after night 0.

## Risks

| Risk | Mitigation |
|---|---|
| A night breaks a lane rule while nobody watches | Every check is automated (inventory diff, sweep to 0, pkill, password scan); any failure writes `STOP` and later nights refuse to start (T4 test). |
| Replays overrun the night (round 5 took 2 h 30 min for one class) | Hard 90 min cap; a class whose replay budget would pass the cap is `deferred`, not started (T3 pure planner). |
| Host outage or a failed login looks like "no findings" | `status: invalid` is separate from `ok`; the digest counts invalid and missed nights and never treats them as zero-finding nights. |
| Class signatures too fine (every message unique) or too coarse (new bugs hidden as known) | Normalise ids, numbers and URLs out of messages; test on round 1–5 traces that each known defect maps to one class and the noise classes match. |
| The Mac sleeps at 02:00 | Recorded as `missed`; Open Question 2 (pmset wake) is the owner's call. |

## Verification checkpoints

1. After T1–T3: `npx vitest run skills/qa-test-plan/scripts/test/formal` green; classes from the round 1–5 traces listed and reviewed.
2. After T4–T5: `bash tests/formal_rotation_night.sh` green (DRY_RUN, STOP refusal, no credential printed); `digest.mjs` on synthetic nights.
3. After T6: scorecard tests green; Playwright desktop and mobile screenshots of the weekly view in `output/playwright/`.
4. After T7: night 0 `night.json` valid, safety clean; results in backtest-results.md. Owner go/no-go for nightly runs.
