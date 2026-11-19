# Spec: `scheduler` (automation-review, V1)

Status: **approved 2026-11-18**. Module of [CAPABILITY-MAP.md](CAPABILITY-MAP.md).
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

*Built in T24 (2026-11-19):* `scripts/scheduled.sh <profile> [--force]` (bash 3.2, as launchd runs it):
refuse inside an agent session (exit 2, logged `inside-agent-session`) → per-profile mkdir lock
`<data root>/output/automation-review/logs/scheduled-<profile>.lock` with the holder pid (a dead pid, or no
pid after 5 min, is stale; held → `lock-held`, exit 0) → gate `run.sh schedule due --profile <p> [--force]`
(read-only JSON: `due`, `reason`, `slot`, `logSlot`, `lastRendered`, `open` = the newest unfinished run created
at or after the slot, `latest`) → `claude` on PATH or `no-binary`, exit 2. Session A resumes `open` when there
is one, else starts a run. Profiles carry `schedule.model` (pinned `claude-opus-5-5`) and `schedule.tools
{ review, hand }` (permission rules; `{dataRoot}` expands to the absolute data root). Prompts are versioned in
`skills/automation-review/scheduled/prompts/session-{a,b}.md`. The proxy is **not** exported: runs already
give the profile proxy to their Jenkins and Spectre children only (`jenkinsIo.childEnv`, `curl -x`), and the
session's own traffic keeps the owner's environment (the plist passes `HTTP(S)_PROXY` from install time).
Session JSON goes to `<data root>/output/automation-review/logs/sessions/<profile>-<stamp>-<A|B>.json`
(+ `.err.log`, 0600). Lines: a skip has `session: null, runId: null, state: skipped, reason`; a session line
has the run it worked on (a run newer than the latest before it, or the run it resumed) or, when it made
none, `runId: null, state: skipped, reason: no-run`; a timeout has `exitCode: null, reason: timeout`. Exit 0
chain done or normal skip, 1 a session failed or stopped short of its state (`handed-off` for A,
`re-rendered` for B) or a gate error, 2 environment, 124 timeout. Timeouts override:
`AUTOMATION_REVIEW_SESSION_A_TIMEOUT_S`, `AUTOMATION_REVIEW_SESSION_B_TIMEOUT_S`. The flags are in ADR 0054
"Implementation".

### Install

`run.sh schedule install|status|uninstall [--profile <p>]` writes, loads, reports or removes the
plist. The plist builder `skills/harness-scorecard/scripts/lib/schedule/plist.mjs` moves to
`lib/schedule/plist.mjs`, because two skills now use it (the scorecard imports the new path; its
tests move with it). Logs go to `<data root>/automation-review/logs/<profile>.{out,err}.log`, not
`/tmp`.

### Clarified in T21 (2026-11-19): `schedule-log.jsonl` line shape

The scorecard's `areview.on-schedule` reads this log before `scheduled.sh` exists (T24), so the
minimal line shape is fixed here and validated by `lib/qa-review/scheduleLog.mjs`
(`validateScheduleLine`), which `scheduled.sh` must write by. One JSON object per line, appended to
`<data root>/output/automation-review/registry/schedule-log.jsonl` (`scheduleLogPath`):

```
{ slot, profile, runId, session, startedAt, endedAt, state, exitCode, reason? }
```

- `slot`: ISO-8601 UTC instant of the slot the invocation serves, the latest slot at or before
  `startedAt` (since T23: the latest weekday slot of the settings in effect, see "Owner change
  2026-11-19"; before T23 this read "slots every 48 h from the install anchor").
- `profile`: the profile name. `runId`: the run the session worked on (a run of that profile), or
  `null` for a gate skip or a failure before a run existed.
- `session`: `A`, `B`, or `null` for a gate skip.
- `startedAt`, `endedAt`: ISO-8601 UTC; a line is appended after the session ends, so both are set.
- `state`: the run state the session left the run at (a run.json state), or `skipped` (gate not due,
  lock held, no binary); `reason` gives the words for a skip (`not-due`, `lock-held`, …) and is
  non-empty when present.
- `exitCode`: the session's exit code, or `null` (timed out or killed).

Scoring (`areview.on-schedule`): the due slots of a profile are its weekday slots rebuilt from the
settings history (T23, "Owner change 2026-11-19"; this replaced "every 48 h"), from its earliest logged
slot up to the end of the as-of day (Asia/Shanghai). Before the first settings line, or with no
settings file, the default Mon / Wed / Fri applies at the time of day of that earliest logged slot. A slot is met when a line with that profile and
`slot` reaches `rendered` or a later state (`SLOT_MET_STATES`) with `endedAt` within 24 h of the slot.
An unmet slot is pending while its 24 h window can still be open on the as-of day, else missed; a slot
with no line at all (the Mac was off) is missed. A slot before the first logged line is not seen (the
first trigger after install always logs one). No log at all: the metric is unavailable
(`NO_SCHEDULE_LOG`), never 0.

## Owner change 2026-11-19: weekday cadence, adjustable and switchable from the scorecard

Supersedes the 48 h cadence above (the owner's request after T22b; "Ask first: changing the cadence"
is answered). Everything else in this spec (headless sessions A and B, lock, launcher pin, logs,
`schedule-log.jsonl` shape) stands.

- **Settings, per profile:** `{ enabled, days, at }`. Default `enabled: true`, `days: [mon, wed, fri]`,
  `at` = `profile.schedule.at` (afternoon 13:30, reporteditor 10:00), in the profile's time zone.
- **Stored** append-only in `<data root>/output/automation-review/registry/schedule-settings.jsonl`:
  `{ profile, enabled, days, at, changedAt, by }` (`by`: `cli` | `scorecard`). The latest line per profile
  is in effect; no line = the default. One writer module, `lib/schedule/settings.mjs` (shared by both
  skills: validate, read latest, append), used by the automation-review CLI and the scorecard server.
- **Trigger:** the LaunchAgent still fires daily at `at` (and on wake). A change of `at` rewrites and
  reloads the plist through the same install code; a change of `days` or `enabled` needs no reinstall.
- **Gate (pure):** `due({ settings, lastRendered, now })` → run when enabled, and the latest slot at or
  before `now` (slots = the enabled weekdays at `at`) has no rendered run at or after it and is less
  than 24 h old (sleep catch-up). Skips log `reason`: `disabled`, `not-due`. `--force` overrides.
- **Slots for `areview.on-schedule`:** rebuilt from the settings history: the weekday slots each
  settings line puts in effect from its `changedAt`; disabled periods have no slots. No settings file =
  the default from the profile's earliest logged slot (the rule above, with weekdays in place of 48 h).
- **CLI:** `run.sh schedule install|status|uninstall|set --profile <p> [--days mon,wed,fri] [--at HH:MM]
  [--enable|--disable]`. `status` shows the settings, LaunchAgent state, next slot and the last log lines.
- **Scorecard:** a Schedule panel on the Automation review tab, one row per profile: an on/off toggle,
  weekday checkboxes, time, next run, last result. Save goes to a server endpoint that only answers on
  127.0.0.1 (as Refresh and answers do under `serve --public`) and calls `lib/schedule/settings.mjs` (and
  install for an `at` change). The scorecard never starts a review run itself.
  *Clarified in T23b:* one writer. The scorecard server runs the automation-review CLI (`node
  skills/automation-review/scripts/run.mjs schedule status|set`, execFile with an argument array, no shell,
  20 s timeout, `QA_SKILLS_MAIN_ROOT` = the scorecard data root), so `lib/schedule/settings.mjs` and the
  install code are reached only through it; `set` gets `--by scorecard` (`--by` defaults to `cli`). Routes:
  `GET /api/schedule` → `[{ profile, timeZone, settings, settingsFrom, installed, loaded, scheduledShPresent,
  nextSlot, lastLines }]` (no local paths: LAN viewers read it); `POST /api/schedule { profile, enabled, days, at }`
  → 400 `INVALID_SETTINGS` with the validator errors, 404 `UNKNOWN_PROFILE`, 403 under the Refresh guard,
  502 when the CLI fails, else 200 `{ status, line, reloaded }`. Profiles = the names of
  `skills/automation-review/profiles/*.json`. Off with no weekday checked keeps the earlier days (the CLI takes
  no empty `--days`; days do nothing while off).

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
