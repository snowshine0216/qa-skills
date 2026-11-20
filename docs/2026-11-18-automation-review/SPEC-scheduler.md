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

## F2 (owner, 2026-11-19 / 2026-11-20): the Grok bot triggers scheduled runs; no LaunchAgent

Status: **approved 2026-11-20 (owner).** Supersedes the LaunchAgent trigger and "Install" above, and the launchd part of
ADR 0054 (amended there). Everything that does not depend on launchd stands: weekday settings, `schedule set`, the `due`
gate, the lock, sessions A and B, the launcher pin, `schedule-log.jsonl`, the scorecard Schedule panel and
`areview.on-schedule`. The afternoon LaunchAgent was uninstalled 2026-11-19.

### Facts the design rests on (checked 2026-11-20 in the installed Grok docs, `~/.grok/docs/user-guide/20-background-tasks.md`, `04-slash-commands.md`)

- Grok schedules with `scheduler_create { interval, prompt, recurring, durable, fire_immediately }`: **interval only**
  (`60s` minimum, `Nm`, `Nh`, `Nd`), no time of day or weekday. Each fire runs as a detached background subagent of the
  Grok session that holds the schedule; `durable: true` keeps it across sessions.
- Recurring tasks expire after **7 days** (documented for `/loop`, a wrapper over the scheduler; whether `durable` tasks
  expire too is confirmed in F2c).
- A fire runs inside a Grok session, so `GROK_SESSION_ID` is set, and today's `scheduled.sh` refuses with
  `inside-agent-session` (exit 2).

### Trigger

- The **automation-review Grok bot** (a Grok session on this Mac, its instructions versioned in
  `skills/automation-review/scheduled/grok-bot.md`) holds one durable recurring task per profile, **interval `1h`**,
  whose prompt runs exactly `bash skills/automation-review/scripts/scheduled.sh <profile> --trigger grok-bot` from the
  primary checkout and reports the exit code and the last schedule-log line. Nothing else.
- Weekday and time of day keep coming from the settings: an hourly fire asks the existing `due` gate, so a run starts in
  the first fire at or after a slot (at most 1 h late, inside the 24 h window), and a slot missed while the Mac or the bot
  was off is caught up within 24 h, as before.
- **Renewal:** on each fire the bot checks `scheduler_list` and re-creates a task whose expiry is less than 48 h away. A
  lapsed schedule shows as missed slots in `areview.on-schedule`; nothing hides it.
- The bot's tool rules allow only that command (`Bash(bash skills/automation-review/scripts/scheduled.sh:*)`) and the
  `scheduler_*` tools. The bot never runs `claude` itself: `claude` still appears only in `scheduled.sh`.

### `scheduled.sh --trigger grok-bot`

- Allows exactly `GROK_SESSION_ID` to be set (the trigger's session) and still refuses `CLAUDECODE`,
  `CLAUDE_CODE_SESSION_ID`, `CODEX_THREAD_ID`, `CODEX_SESSION_ID` (a Claude or Codex parent would make `claude` a nested
  agent). Without the flag, the current refusal stands.
- Removes every `GROK_*` variable from the `claude` child's environment, so the Claude session does not look nested to
  anything that reads those variables (run receipts, the launcher's own guard).
- Writes `trigger: 'grok-bot' | 'terminal'` on each schedule-log line (additive; `validateScheduleLine` accepts extra
  fields; the scorecard may show it).
- **Hourly `not-due` skips are not appended** to `schedule-log.jsonl` (24 lines a day per profile would bury the slot
  lines; `on-schedule` scores only slots). Every other skip (`disabled` on a slot, `lock-held`, `no-binary`,
  `no-playwright-cli`, `inside-agent-session`) is still logged. `not-due` goes to the session log directory only.
- Preflights unchanged (node, `playwright-cli` on PATH): the Grok session's PATH must carry them; `grok-bot.md` says how.

### Removed

- `run.sh schedule install|uninstall`, `scripts/lib/schedule/{agent,agentSpec}.mjs`, `scripts/lib/schedule/scheduledEntry.mjs`
  (the launchd wrapper) and their tests. `lib/schedule/plist.mjs` stays: the scorecard's own schedule uses it.
- `schedule status` and `GET /api/schedule` drop `installed` / `loaded`; they show `trigger` and the last fire (the newest
  schedule-log line of that profile, or the newest session log). The panel's "LaunchAgent installed / install command"
  becomes "Trigger: Grok bot — last fire <time>". An `at` change rewrites nothing outside the settings file.

### Sessions C and D (added by F4 / F5)

The owner asked for them on 2026-11-20 (this spec's "Ask first: adding a third session" is answered). They are specified
in `SPEC-actions.md`; the session enum of `validateScheduleLine` grows with them.

- **Session C exists (F4, 2026-11-20).** `schedule due` reports `fileReady` (the approved tickets of the profile's runs of the
  last 30 days, `handoff.jira` configured); `scheduled.sh` then runs session C (`scheduled/prompts/session-c.md`,
  `schedule.tools.file`, the pinned model, 30 min, exit 124 on timeout) after A and B, or on its own on a fire that is not
  due or disabled, and also after an A / B failure or a `no-playwright-cli` skip. A not-due fire with nothing ready stays
  a fire-log line only. `validateScheduleLine` takes `session` ∈ `A | B | C | D | null`; a C line names the run of the first
  ready case with its state, and `areview.on-schedule` counts only A / B lines toward a slot (a C / D line never meets one).
- **Session D exists (F5, 2026-11-20).** `schedule due` reports `fixReady` (the approved fixes of an `approved-draft`
  profile's runs of the last 30 days, oldest approval first, one per TC, at most `handoff.fix.maxPerRun` = 3); `scheduled.sh`
  then runs session D once per entry, each its own `claude -p` (`scheduled/prompts/session-d.md` filled for that one case,
  `schedule.tools.fix`, the pinned model, 90 min, exit 124 on timeout), after A, B and C, also on a not-due or disabled fire
  and after an A / B failure. A failed or timed-out D does not stop the next; the fire's exit code is the chain's first
  failure, else C's, else the first D's. The fire's lock holds while the fixes run (a later fire logs `lock-held`). A D line
  names the run of its case with its state. The unattended fix itself (qa-wdio-fix-jobs `--mode approved-draft`) is
  ADR 0055. Amended after the security audit (SPEC-actions "Amended after the F4 / F5 security audit"): C and D agents
  have no shell; `scheduled.sh` runs `finish-file` after C and `prepare-fix` / `finish-fix` (bounded,
  `settle-fix` when killed) around D; D's agent part is 60 min, its chain 90 min; a case without a result is recorded
  failed and counts as a failure; test seams need `--trigger terminal --test-seams`.

### Testing (F2)

- Bash (`tests/automation_review_scheduled.sh`, fake `claude`): `--trigger grok-bot` with `GROK_SESSION_ID` set runs;
  with `CLAUDECODE` or a Codex variable set still refuses; the fake `claude` sees no `GROK_*` variable; `not-due` writes no
  schedule-log line; other skips do; `trigger` field present.
- Removal: `schedule install` is an unknown verb; scorecard schedule API / panel tests updated; Playwright 1440 + 390 of the
  panel.
- Launcher pin test unchanged and green; `noBridgeSelector` green.
- Live (F2c): the bot created from `grok-bot.md`, one hourly fire seen as a not-due skip in the session logs, one forced chain
  (`--force`) reaching `re-rendered` with two schedule-log lines carrying `trigger: grok-bot`.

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
