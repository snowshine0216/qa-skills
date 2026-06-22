# Auto Expert intake / case-service load test

Load-tests MicroStrategy's **Auto Expert case service** by replaying the browser's REST traffic
under controlled concurrency. Two load shapes:

- **intake-only** (`--mode stress` / `--mode pilot`) — replays `POST /api/autoExpert/intake`
  (the case service in isolation). The intake body is self-contained; no dossier instance is
  created per call.
- **full flow** (`--mode flow`) — replays a realistic dashboard-open per iteration:
  `POST /dossiers/{id}/instances` → `GET /instances/{mid}` → `POST /autoExpert/intake`. Stresses
  iServer rendering **and** the case service, and reports metrics per API.

Closed-loop concurrency model: "concurrency N" = N virtual users, each `send → await → repeat`,
so up to **N requests are in flight at once** and resulting RPS = N ÷ mean latency.

## Setup

### Auth — pick one (read from env, never from config or CLI args)

**A. Login with credentials** (harness logs in, auto-refreshes on `401`):

```bash
export LT_USER='Administrator'
export LT_PASS='…'
```

**B. Static captured session** (no login; use a session copied from the browser DevTools —
this is what the luna results below used). Cannot re-auth on `401`, so if the token expires
mid-run those requests count as errors — re-copy a fresh one.

```bash
export LT_TOKEN='<iSession / x-mstr-authtoken value>'
export LT_COOKIE='iSession=…; JSESSIONID=…; MSTRDEVICEID=…; library-ingress="…"'   # full Cookie header
```

The harness uses `LT_TOKEN`+`LT_COOKIE` if present, otherwise `LT_USER`+`LT_PASS`.

### File-descriptor limit (for concurrency above ~1000)

```bash
ulimit -n 65536   # each in-flight request is a socket; default 256 on macOS is too low
```

## CLI

```bash
node load-test/src/run.mjs [--mode stress|pilot|flow] [--config <path>] [--once] [--dry-run] [--run-id <id>]
```

| Flag | Default | Meaning |
|------|---------|---------|
| `--mode` | `stress` | `stress` runs `config.stages`; `pilot` runs the step-up `config.pilot` ladder + reports the knee; `flow` runs the 3-call dashboard-open per iteration |
| `--config` | `load-test/config.json` | which config file to use |
| `--once` | off | run **one** iteration, print each sub-call's status, exit (the "1 case" pilot — use to validate a session before a big run) |
| `--dry-run` | off | print resolved config + stages, send nothing |
| `--run-id` | timestamp | names the output dir `output/load-test/<run-id>/` |

Exit codes: `0` clean · `2` circuit-breaker aborted · `3` `--once` had a failure · `1` error.

## Output

Each run writes `output/load-test/<run-id>/`:
- `report.md` / `report.json` — overall + per-stage + (flow) per-API throughput/RPS/latency
  percentiles/error-rate, plus the pilot knee.
- `config.resolved.json` — effective config with secrets masked.

Background runs in this repo also tee a `output/load-test/<run-id>.console.log` with a per-2s
progress trace (cumulative requests + error rate) — useful when a run is aborted before the
report is written.

## Config files (catalog)

Credentials/session are NOT in these files — they come from env (above). Each file sets the
target, load profile, breaker, and the captured request template.

| File | Env | Mode | Profile |
|------|-----|------|---------|
| `config.json` | env-4apau… (login) | pilot / stress | pilot knee; stress = smoke→ramp→sustain to 200 |
| `config.capacity.json` | env-4apau… | pilot | 250→3000 step-up (find hard ceiling) |
| `config.sustained.json` | env-4apau… | pilot | 100→300, 30s holds (sustainable knee) |
| `config.ceiling.json` | env-4apau… | pilot | 300→3000, 10s holds (burst ceiling) |
| `config.luna.json` | luna (static session) | flow | flat 1000 for 5min; full dashboard-open flow |
| `config.luna-intake.json` | luna | stress | intake-only ramp 200→1000 + 5-min sustain |
| `config.luna-rampup.json` | luna | stress | intake-only ramp 1000→2000→4000→5000 |

### Config schema

```jsonc
{
  "baseUrl": "https://<host>/MicroStrategyLibrary",
  "loginPath": "/api/auth/login",            // only used in login mode
  "dossierId": "…", "projectId": "…", "applicationId": "…",  // flow mode only
  "requestTimeoutMs": 10000,                  // per-request AbortSignal timeout
  "stages": [ { "name": "…", "concurrency": 200, "durationSec": 60 },
              { "name": "ramp", "from": 0, "to": 200, "rampSec": 120 } ],  // stress/flow
  "pilot":   { "levels": [200,400,800], "holdSec": 30, "maxErrorRate": 0.05 }, // pilot
  "breaker": { "windowSec": 10, "minSamples": 50, "maxErrorRate": 0.1, "maxP99Ms": 10000 },
  "template": { "interactions": [], "errors": [], "networkErrors": [ … ], "metadata": { … } }
}
```

`buildIntakeBody` clones `template` per iteration, stamps a fresh `networkErrors[].timestamp`,
and injects a per-iteration nonce into `metadata.userAgent` so cases aren't deduped.

## Reproducing the results

> The case service is async (`202 Accepted`) and enqueued cases **cannot be deleted** — a heavy
> run leaves a backlog that drains at the service's rate. **Drain/restart between heavy runs** and
> always validate with `--once` (or `--mode pilot`) first; a stale-backlog env breaks far earlier
> than a fresh one.

### luna — intake-only (results in the Confluence report)

```bash
export LT_TOKEN='…'; export LT_COOKIE='iSession=…; JSESSIONID=…; …'
ulimit -n 65536

# Validate the session with one full flow (instance→get→intake)
node load-test/src/run.mjs --mode flow --once --config load-test/config.luna.json

# Round 1 — intake-only ramp 200→1000 + 5-min sustain @1000  (→ 0 errors, ~460 RPS flat)
node load-test/src/run.mjs --mode stress --config load-test/config.luna-intake.json --run-id luna-intake-ramp

# Round 2 — intake-only ramp 1000→2000→4000→5000  (→ collapses at ~4000)
node load-test/src/run.mjs --mode stress --config load-test/config.luna-rampup.json --run-id luna-rampup-5k

# Full dashboard-open flow @1000 concurrent  (→ instance creation is the bottleneck)
node load-test/src/run.mjs --mode flow --config load-test/config.luna.json --run-id luna-flow-1000
```

### env-4apau… — login-based capacity probes

```bash
export LT_USER='Administrator'; export LT_PASS='…'
node load-test/src/run.mjs --mode pilot    --config load-test/config.sustained.json   # sustainable knee (~250)
node load-test/src/run.mjs --mode pilot    --config load-test/config.ceiling.json     # burst ceiling (~2000)
node load-test/src/run.mjs --mode stress   --config load-test/config.json             # staircase to 200
```

## Safety & known limitations

- **Circuit breaker** (`config.breaker`): aborts when a rolling window shows error-rate >
  `maxErrorRate` or p99 > `maxP99Ms`; drains in-flight requests and still writes a report.
- **Breaker stall gap:** when the server fully hangs under overload, too few requests complete to
  meet the breaker's `minSamples`-per-window, so it **cannot auto-abort** — watch the console and
  stop manually (a throughput-stall detector is the planned fix).
- **Static token** can't re-auth on `401`; refresh it manually if a long run starts erroring.
- High concurrency from one Node process means the client also does heavy work (TLS, sockets); at
  ~4000+ some latency includes client overhead — but throughput collapse is server-side.
- A 30-concurrent burst once took a trial backend to `503 "no healthy upstream"`. Coordinate
  before running against a shared environment.

## Design

Spec: `docs/superpowers/specs/2026-06-19-load-test-autoexpert-intake-design.md`. TDD; run tests
with `npx vitest run load-test/`.

| Module | Kind | Responsibility |
|--------|------|----------------|
| `config.mjs` | pure | parse + validate config; creds from `LT_USER/LT_PASS` or static session from `LT_TOKEN/LT_COOKIE` |
| `auth.mjs` | IO | `login` → `{ token, cookieHeader }` |
| `intake.mjs` | pure + IO | `buildIntakeBody`; `postIntake`; `makeIntakeRequester` (intake-only, 401 re-auth) |
| `flow.mjs` | pure + IO | `parseInstanceId`; `makeFlowRequester` (instance→get→intake, per-API `ok`; get-500 is expected) |
| `pool.mjs` | IO | staged closed-loop concurrency driver (`drive`/`runStages`), array-flatten, per-stage summaries |
| `breaker.mjs` | pure | rolling-window circuit-breaker evaluation |
| `pilot.mjs` | pure | step-up stage planning + knee detection |
| `metrics.mjs` | pure | aggregate samples → percentiles, RPS, error rate (single-pass min/max — safe on large runs) |
| `report.mjs` | pure + IO | format + write `report.{md,json}` (overall / per-stage / per-API / knee) |
| `run.mjs` | entry | parse args, pick session + requester, run, report |
