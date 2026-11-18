# Spec: `scheduler` (automation-review, V1)

Status: **draft for approval, 2026-11-18**. Module of [CAPABILITY-MAP.md](CAPABILITY-MAP.md).
Depends on `review-run`, `hand-check`. Implements ADR 0054 (accepted when this spec is approved).

## Objective

Run each profile every other day without you present. Catch up after the Mac sleeps, never run a
profile twice at once, and leave a log that `areview.on-schedule` can score.

## Behavior

### Trigger and gate

- One LaunchAgent per profile, `com.qa-skills.automation-review.<profile>`, fires **daily** at
  `profile.schedule.at` (afternoon 13:30, reporteditor 10:00: after the nightly builds finish,
  close to the Grok bots' old times). launchd runs a missed time on wake.
- `scripts/scheduled.sh <profile>` asks the pure gate
  `due({ lastRendered, now, everyHours: 48, catchUpAfterHours: 40 })`. It runs when the last
  rendered run is ≥ 40 h old (so a 13:30 slot two days later always qualifies). Otherwise it logs
  `skipped: not-due`. `--force` overrides the gate.
- **Slots** for `on-schedule` are fixed in advance: every 48 h from the install date, at the
  profile's time. A slot is met when a run reaches `rendered` within 24 h of it.

### Headless sessions (ADR 0054)

```
scheduled.sh <profile>
  ├─ gate + per-profile lock + export proxy env
  ├─ session A: claude (non-interactive) "/automation-review scheduled --profile <p>"
  │     pinned model, fixed tool allow-list, timeout 90 min
  │     → run → dispatch judge/synth → resume → rendered → handed-off
  ├─ session B: claude (non-interactive) "/automation-review hand --run <dir>"
  │     timeout 120 min → hand checks one at a time → hand-resume → re-rendered
  └─ append schedule-log.jsonl { slot, profile, runId, session: A|B, startedAt, endedAt, state, exitCode }
```

- The model and tool allow-list live in the profile (`schedule.model`, `schedule.tools`). The
  launcher passes them explicitly. A missing `claude` binary is exit 2, logged, never a fallback to
  anything else.
- The exact non-interactive flags (prompt mode, model, allowed tools, permission mode, output
  format) are confirmed against current Claude Code documentation when this module is built (ADR
  0054). The spec pins the behavior, not flag spellings.
- A session that fails or times out leaves the run at its last state. Session B is skipped when
  session A didn't reach `handed-off`. The next trigger resumes the open run instead of starting a
  new one.
- `claude` may appear only in `scripts/scheduled.sh`. A test pins that, next to
  `noBridgeSelector.test.mjs`.

### Install

`run.sh schedule install|status|uninstall [--profile <p>]` writes, loads, reports or removes the
plist. The plist builder `skills/harness-scorecard/scripts/lib/schedule/plist.mjs` moves to
`lib/schedule/plist.mjs`, because two skills now use it (the scorecard imports the new path; its
tests move with it). Logs go to `<data root>/automation-review/logs/<profile>.{out,err}.log`, not
`/tmp`.

## Testing strategy

- Pure: the `due` gate table (fresh, 40 h boundary, sleep catch-up, force), slot computation, and
  slot met / missed.
- Plist builder snapshot after the move; the scorecard's schedule tests still pass.
- Bats test of `scheduled.sh` with a fake `claude` on `PATH` that records its arguments: gate skip,
  lock held, session B skipped after an A failure, and log lines written.
- Launcher pin test: `claude` appears in no other tracked script.
- Live check (manual, recorded in the plan): install for one profile, force one scheduled run, and
  confirm stamps, report and log.

## Boundaries

- Always: one LaunchAgent per profile; lock; explicit model; logs in the data root.
- Ask first: changing the cadence or times; adding a third session.
- Never: start an agent CLI from anywhere except `scheduled.sh`; run when the lock is held.

## Success criteria

1. CAPABILITY-MAP criterion 6: every other day per profile, catch-up after sleep, no overlap,
   missed slots visible in `areview.on-schedule`.
2. A forced scheduled run produces a rendered report, session stamps for A and B, and two log lines.

## Note

The LaunchAgent runs only while you are logged in on this Mac (it needs the lab proxy and your
browser tooling). A machine that is off at a slot shows as a missed slot. Nothing hides it.
