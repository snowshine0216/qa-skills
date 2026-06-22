# Load Test — Auto Expert Intake / Case Service

**Date:** 2026-06-19
**Status:** Design approved (pending spec review)
**Target env:** `https://env-4apau1cx8nh32vpj.trial.cloud.strategy.com/MicroStrategyLibrary` (MicroStrategy **trial cloud** environment)

## Goal

Load-test the **case service** that sits behind MicroStrategy's **Auto Expert intake API**
(`POST /api/autoExpert/intake`). Reproduce the request the Library UI sends, then replay it
as raw REST calls under controlled concurrency to measure case-service throughput and find
its breaking point.

## Background / Recon findings

The dashboard `…/app/884AD04A11EAB17E16F90080EF15F6DA/01682BB3C2460DAD70FD858F536DC33E/K53--K46`
is named **`cube-error`**; its dataset fails to load (`GET …/instances/{id}` → `500`). On that
failure the Library client posts a diagnostic **case** to the intake endpoint.

Network capture (via `playwright-cli` tracing, logged in as `Administrator`) identified the
request chain on dashboard open:

| # | Request | Result | Role |
|---|---------|--------|------|
| 1 | `POST /api/auth/login` (`loginMode:1`) | `204` + `X-MSTR-AuthToken` + cookies | session |
| 2 | `POST /api/dossiers/{objId}/instances` | `201` | create dossier instance |
| 3 | `GET /api/dossiers/{objId}/instances/{instId}?includeTOC=true&…` | `500` | load (fails → cube-error) |
| 4 | **`POST /api/autoExpert/intake`** | **`202 Accepted`** | **intake → case service (async)** |

### Intake request shape (captured, 725 bytes)

```jsonc
{
  "interactions": [],
  "errors": [],
  "networkErrors": [
    {
      "timestamp": 1781858579935,
      "url": "/MicroStrategyLibrary/api/dossiers/{objId}/instances/{instId}?includeTOC=true&…",
      "method": "GET",
      "status": 500,
      "statusText": "Internal Server Error",
      "pluginId": "detection"
    }
  ],
  "metadata": {
    "url": "https://…/app/{projId}/{objId}/K53--K46?continue",
    "userAgent": "…",
    "userId": "54F3D26011D2896560009A8E67019608"
  }
}
```

Headers: `Content-Type: application/json`, `X-MSTR-AuthToken: <token>`, session cookies
(`iSession`, `JSESSIONID`, `MSTRDEVICEID`, `library-ingress`). On this env the
`X-MSTR-AuthToken` value equals the `iSession` cookie value.

### Key design-driving facts

1. **The intake payload is self-contained.** It does *not* require a fresh dossier instance
   per call — `instanceId` appears only as a string inside `networkErrors[].url`. We can POST a
   templated body directly. **No instance creation per iteration.**
2. **Intake is async** — `202 Accepted` with an empty body. Each POST enqueues a case for the
   case service. There is **no API to delete enqueued cases**; a heavy run is not reversible.
3. **Validated end-to-end** during recon: programmatic login → replay one intake → `202`.

## Decisions (locked with user)

| Decision | Choice |
|----------|--------|
| Iteration scope | **Hammer intake only** — replay `POST /api/autoExpert/intake` with a templated body |
| Auth model | **Single shared admin token**, reused by all virtual users; auto-refresh once on `401` |
| Tooling | **Node ESM + native `fetch`** (+ `undici` Agent for socket pooling); no external load tool |
| Stress profile | **Staircase to 200**: ramp 0→200 concurrent over ~2 min, hold 200 for 10 min |
| Smoke gate | A ~5-VU / 30 s smoke stage runs first and must pass before heavy stages start |
| Auto-abort circuit breaker | Stop the run if a rolling window shows **error-rate > 10%** OR **p99 > 10 s** |
| Location | `load-test/` at repo root |

## Architecture

Pure functions separated from I/O (repo FP rules), modules < 200 lines, TDD.

```
load-test/
  README.md
  config.example.json          # base URL, dashboard ids, default load profile (no creds)
  src/
    config.mjs        # pure  — parse + validate config; read creds from env
    auth.mjs          # I/O   — login() → {token, cookieHeader}; refresh on 401
    intake.mjs        # pure  — buildIntakeBody(template, vars); I/O — postIntake(session, body)
    pool.mjs          # I/O   — staged closed-loop concurrency driver + circuit breaker
    metrics.mjs       # pure  — aggregate samples → count, rps, errorRate, p50/p90/p95/p99
    report.mjs        # pure  — format metrics → md/json; I/O — write to output dir
    run.mjs           # entry — compose login → smoke → staged pool → metrics → report
  test/
    config.test.mjs
    intake.test.mjs
    metrics.test.mjs
    pool.test.mjs
    run.smoke.test.mjs         # subprocess smoke test of the entry guard
```

### Data flow

```
env + config.json
   → config.load()                      (pure: validate)
   → auth.login()                       (I/O: one shared session)
   → pool.runStages(stages, () => intake.postIntake(session, intake.buildBody(template, vars)))
        each completed request → metrics sample {tStart, tEnd, status, ok}
        rolling window → circuit breaker → abort if breached
   → metrics.summarize(samples)         (pure)
   → report.write(summary, runDir)      (I/O)
```

### Module contracts

- **config.mjs** — `loadConfig(rawJson, env) → { baseUrl, intakePath, loginPath, template, stages, breaker }`.
  Throws on missing required env (`LT_USER`, `LT_PASS`) or malformed profile. Pure.
- **auth.mjs** — `login(baseUrl, {user, pass}) → { token, cookieHeader }` (I/O).
  `withRefresh(session, doRequest)` re-logins once on `401` and retries.
- **intake.mjs** — `buildIntakeBody(template, { iteration, nowMs }) → object` (pure): clones the
  captured template, overwrites `networkErrors[*].timestamp` and injects a per-iteration nonce
  into `metadata` (e.g. `metadata.userAgent = "loadtest#<iteration>"`) so cases are distinct.
  `postIntake(session, baseUrl, body) → { status, ok, ms }` (I/O via `fetch`).
- **pool.mjs** — `runStages({ stages, breaker, makeRequest, onSample }) → samples` (I/O).
  Closed-loop: each "virtual user" loops `await makeRequest()` then repeats until the stage's
  duration elapses; concurrency level changes between stages. Evaluates the breaker on a rolling
  window after each sample; on breach, signals abort and drains in-flight requests.
- **metrics.mjs** — `summarize(samples) → { count, durationMs, rps, byStatus, errorRate, latency:{min,mean,p50,p90,p95,p99,max} }`.
  Pure. Percentiles via sorted-array nearest-rank.
- **report.mjs** — `formatMarkdown(summary, meta) → string`, `formatJson(...)`; `write(runDir, ...)` (I/O).

### Stage model

```jsonc
"stages": [
  { "name": "smoke",   "concurrency": 5,   "durationSec": 30,  "gate": true },
  { "name": "ramp",    "from": 0, "to": 200, "rampSec": 120 },
  { "name": "sustain", "concurrency": 200, "durationSec": 600 }
]
```

- `gate:true` → if this stage's error-rate is non-trivial, abort before later stages.
- Ramp interpolates concurrency linearly across `rampSec`.

### Circuit breaker

```jsonc
"breaker": { "windowSec": 10, "minSamples": 50, "maxErrorRate": 0.10, "maxP99Ms": 10000 }
```

Evaluated on a rolling time window; needs `minSamples` before it can trip (avoid early-noise
aborts). On trip: stop launching, drain in-flight, mark the run `aborted`, still write a report.

### HTTP / concurrency notes

- `setGlobalDispatcher(new Agent({ connections: <peakConcurrency + headroom>, pipelining: 1 }))`
  so hundreds of concurrent sockets actually open (Node's default per-origin cap is low).
- Per request: measure `performance.now()` around `fetch`; treat `202`/`2xx` as `ok`.
- Keep-alive on; shared cookie header string.

## Output

`output/load-test/<run-id>/` containing:
- `report.md` — human summary: profile, per-stage + overall latency percentiles, RPS,
  status breakdown, whether the breaker tripped.
- `report.json` — machine-readable same data.
- `config.resolved.json` — the effective config (creds redacted).

## Error handling

- Missing creds / config → fail fast with a clear message (no run).
- `401` mid-run → single shared re-auth, then continue; repeated `401` → breaker counts as error.
- Network/`fetch` throw → recorded as a sample with `status: 0, ok: false`.
- Breaker trip → graceful drain + report, exit code `2` (distinguish from clean finish `0`).

## Testing (TDD)

- **Pure units, no mocks:** `config` (valid/invalid/missing-env), `intake.buildIntakeBody`
  (timestamp + nonce variation, no mutation of the template), `metrics.summarize`
  (percentiles, empty input, all-error input).
- **pool.mjs:** drive with an injected fake `makeRequest` (returns canned `{ms,ok,status}`);
  assert concurrency never exceeds the stage level, duration is honored, breaker trips on a
  scripted error burst. No network.
- **Integration (opt-in, real env):** a guarded smoke run (`LT_SMOKE=1`) doing ~5 requests
  against the real intake endpoint, asserting `202`. Skipped by default in CI.
- **Subprocess smoke:** `spawnSync(node, ['load-test/src/run.mjs', '--dry-run'])` exercises the
  main guard without sending load.

## Out of scope (YAGNI)

- Multi-process / cluster workers — a single Node process handles hundreds of concurrent
  I/O-bound requests; revisit only if CPU-bound at very high concurrency.
- Login-per-VU and token pools — not needed for the chosen shared-token model.
- Full open-flow replay (instance create + get) — intake is self-contained; not required.
- Distributed / multi-region load generation.

## Risks

- **Irreversible backlog** on a shared trial env (async cases can't be deleted). Mitigated by
  smoke gate + circuit breaker; coordinate timing with anyone using the env.
- **Session limits / throttling** on the trial tier may cap real throughput below the case
  service's true limit — report will show this as rising `401`/`429`/latency.
- **`X-MSTR-AuthToken` == `iSession`** coupling is env-specific; auth module reads the token
  from the login response header, not by assuming the cookie.
