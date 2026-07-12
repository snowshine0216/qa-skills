# UX Evidence Pre-flight

> **Verified 2026-07-10** against the live URL
> `figma.com/design/6LPtH1nTu6VtmdencRGPLu/Report-Enhancements-2026-Q3` (a BCIN-class
> design deep link). The **Phase-0.5 predicates** section below is the source of truth for
> the preflight gate specced in
> `docs/superpowers/specs/2026-07-10-qa-plan-orchestrator-structural-coverage-design.md` §1.
> The **agent-time capture flow** further down is the pre-spec behavior; the
> `BROWSER_CAPTURE_UNAVAILABLE`-and-continue path it documents is **removed** by §1 (no
> silent degrade), so treat it as historical once the phase-0.5 gate lands.

## Phase-0.5 preflight gate (reuse-first)

Runs before the Phase 1 figma step, **only when `--figma-url` is present** — no link → no
gate, no halt, no provisional state. Access is tiered (reuse an authenticated browser
first); the authentication check is shared by both tiers. Only when a link **was** supplied
and neither tier reaches an authenticated page → `HALT_UX_PREFLIGHT`, non-zero exit,
tier-appropriate remediation (or `--allow-provisional-ux`).

### Tier 1 — reuse a logged-in Chrome via MCP (preferred, zero-friction)

If the `claude-in-chrome` extension is connected to an already-authenticated Chrome, drive
it directly and skip the CDP/9222 dance entirely:
`list_connected_browsers` → `select_browser` / `switch_browser` → `navigate <figma-url>` →
authentication check (below). Verified 2026-07-10: the target URL stayed on `/design/…`
with a live `<canvas>` and no login-wall markers. This is the common case — the operator's
everyday Chrome is usually already signed into Figma — so try it first.

### Tier 2 — CDP attach + prompt-to-login (fallback when no usable MCP)

No connected extension → attach via CDP. Two predicates, then the shared check:

1. **CDP endpoint answers on 9222.**
   `curl -s --max-time 2 http://127.0.0.1:9222/json/version` returns a JSON body. Empty or
   error → CDP not exposed (the running Chrome was not launched with
   `--remote-debugging-port=9222`; a normal Chrome launch does **not** expose it).
2. **`--figma-url` navigates without network error.**
   `playwright-cli attach --cdp=http://127.0.0.1:9222`, then `playwright-cli goto <url>`
   completes without a navigation / DNS / connection error (`goto` awaits load, so any auth
   redirect settles before it returns).
3. **Authentication check.** A freshly launched browser has **no Figma cookies, so the
   `/email_only` login wall is guaranteed** — expected, not a failure: **log into Figma in
   that window, then re-run with `--resume`.** On resume the session is authenticated and
   `goto` stays on `/design/…`. (A prior-resume login passes the check straight through.)

### Authentication check — negative login-wall markers (both tiers; editable when Figma's UI drifts)

Probe after `goto` via `playwright-cli eval`:

```js
() => {
  const q = (s) => !!document.querySelector(s);
  const p = location.pathname;
  const onResource = /^\/(design|file|board|proto|slides)\//.test(p);
  const loginWall =
    /\/(login|email_only|logout)/.test(p) ||                       // path bounced off the resource family
    q('input[type=email]') ||                                      // email-capture field
    (document.body?.innerText || '').includes('Log in to Figma to continue');
  return { authenticated: onResource && !loginWall, pathname: p, loginWall };
}
```

Verified two-state evidence:

| Signal | Unauthenticated (login wall) | Authenticated (success) |
|---|---|---|
| `location.pathname` | `/email_only` (**not** `/login` for `/design/` links) | stays `/design/<key>/…` |
| `input[type=email]` | present | absent |
| body text | "Log in to Figma to continue" | — |
| `<canvas>` | absent | present |
| `document.title` | generic "Figma" | the file name, e.g. "Report Enhancements 2026 Q3 – Figma" |

> The historical assumption "redirect to `figma.com/login`" is **wrong** for deep design
> links: an unauthenticated `/design/…` URL redirects to **`/email_only`**. The `pathname`
> bounce off `/design|/file|/board|/proto|/slides/` is the most drift-resistant marker; the
> email-input and body-text checks corroborate. Access-denied interstitials (valid session,
> no permission on the file) are out of scope — this predicate only separates "logged in"
> from "login wall".

> Remediation is folded into the tiers above: Tier 1 (MCP) needs no login; Tier 2's
> guaranteed `/email_only` wall is resolved by the in-window login + `--resume`.

---

## Refine leg (--refine mirrors the phase-0.5 gate)

> ADR-0016: `docs/adr/0016-refine-mirrors-phase-0-5-ux-gate-figma-pending-cleared-on-arrival.md`.
> Item spec: `docs/2026-07-12-oracle-recall-refine-gate/items/001-spec.md`.

`--refine` (`skills/qa-plan-orchestrator/scripts/lib/refine.mjs`, `runRefine`) gains its own
**step 0.5 UX-evidence gate** (`refineUxGate.mjs`, `runRefineUxGate`) — placed strictly after the
parse-lint gate (`parseLintBaseline` → `HALT_REFINE_PARSE`, exit 4) and strictly before the
evidence-hash no-op gate (`isRefineNoop` → `REFINE_NOOP`, exit 0). It reuses the exact phase-0.5
practice above rather than a bespoke refine-only check: the same `captureFigmaProbe` /
`decidePreflight` / `FQPO_ALLOW_PROVISIONAL_UX` escape and the same `HALT_UX_PREFLIGHT` renderer
(`uxPreflightHalt.mjs`), parameterized to `PHASE: refine`.

### Skip

No `figma-pending` marker in `task.provisional` → the gate is a no-op: no probe is attempted, no
state changes, and refine proceeds exactly as pre-item-001 behavior (parity with phase 0.5's skip
when `--figma-url`/`seed_figma_url` is absent).

### Capture-arrival recognizer (pure, browser-free — runs BEFORE the probe)

When a marker is present, the gate first asks a deterministic, browser-free question: has real
Figma evidence already landed as a `context/` file, without needing a live session? The recognizer
(`captureArrivalRecognizer.mjs`, `recognizeCaptureArrival`) diffs the persisted
`refine_evidence_manifest.json` against a freshly-built manifest and answers TRUE iff some
new-or-changed `context/` file's basename matches `/figma/i` — EXCLUDING
`context/figma_metadata_<featureId>.md` while it still carries the verbatim `DEFERRED EVIDENCE`
sentinel (the shared constant in `uxEvidenceSentinel.mjs`, matched case-insensitively; also the
single token the phase-1 provisional Figma writer prompt in `promptBuilders.mjs` is instructed to
emit). Concretely: a new `figma_capture_late_<KEY>.md` dropped into `context/`, or a
`figma_metadata_<KEY>.md` rewrite with the sentinel removed, both count as arrival; a metadata
file that still carries the sentinel (new or changed), or any changed/new non-`/figma/i` `context/`
file, does not. This is why arrival is checked before the probe — a capture the operator made
themselves in their own already-authenticated Chrome satisfies the gate with zero live CDP session.

### No arrival → falls back to the phase-0.5 practice above

On no arrival, the gate calls `captureFigmaProbe(task.seed_figma_url, runDir)` then
`decidePreflight` exactly as phase 0.5 does, with three outcomes:

- **pass** (an authenticated session was reached) — re-dispatches the phase-1 Figma evidence leg
  (`buildFigmaRecapturePrompt` + `runSingleAgent`) rather than trusting the probe alone; refine then
  proceeds with `captureArrived: true`. A re-dispatch whose capture doesn't land (the metadata file
  is still provisional after the recapture) is rendered as a **halt** — never a silent proceed —
  with a `capture-failed` reason, so a passing probe followed by a failing capture never clears the
  marker.
- **halt** (unreachable, no flag) — prints `HALT_UX_PREFLIGHT` (same renderer and remediation text
  as phase 0.5, `PHASE: refine`) with an added `EXPECTED_CAPTURE:` line naming the `/figma/i`
  `context/` pattern so a misnamed capture is self-diagnosable, exits 3, and modifies nothing on
  disk — `qa_plan_final.md` and `task.json` are byte-identical to before the halt, and the
  `figma-pending` marker is retained.
- **provisional** (`--allow-provisional-ux` passed, still unreachable) — proceeds with the rest of
  the evidence, retains `figma-pending`, and leaves the PROVISIONAL banner intact; the evidence-hash
  no-op gate still runs afterward (a flag-escaped refine with no changed evidence still yields
  `REFINE_NOOP`, marker retained).

### Conditional clear — figma-pending cleared IFF capture arrived

The commit-phase marker clear in `refine.mjs` no longer fires unconditionally after a successful
refine. It routes through the pure predicate `shouldClearFigmaPending({ markerPresent,
captureArrived })` (`captureArrivalRecognizer.mjs`) — TRUE only when both hold. `captureArrived` is
set solely by the recognizer or a successful pass-path re-dispatch; an operator supplement alone (a
changed non-Figma `context/` file) is enough to pass the no-op gate but leaves `captureArrived`
false, so the marker — and the PROVISIONAL banner — survive the refine.

### Exit codes stay distinct

3 = UX halt (this gate, parity with phase 0.5's `HALT_UX_PREFLIGHT`); 4 = parse-lint
(`HALT_REFINE_PARSE`, unrelated, pre-existing). Because the gate runs strictly before the no-op
gate, a marker + unreachable + no-flag refine halts (exit 3) even when the surrounding evidence set
is otherwise unchanged — a pending marker means the plan still owes evidence, and a bare re-run
should surface that rather than silently re-committing an unchanged baseline.

### CLI

```
bash skills/qa-plan-orchestrator/scripts/run.sh --refine <ISSUE_KEY> [--allow-provisional-ux]
```

`--allow-provisional-ux` is accepted in either position relative to the issue key and exports
`FQPO_ALLOW_PROVISIONAL_UX=true`, exactly mirroring the phase-0.5 pipeline arm.

---

## Agent-time capture flow (pre-spec — superseded by the phase-0.5 gate above)

When Phase 1 of `qa-plan-orchestrator` needs to gather browser-based UX evidence,
use `playwright-cli` CDP attach as the primary browser capture method. MCP Chrome
extension tools block for ~300 s when the extension/daemon is **absent**, so they are not
the default; however, when the `claude-in-chrome` extension is **connected** to an
already-authenticated Chrome it is a verified fallback (remediation path (b) above).

> **Figma and other authenticated sites require a real logged-in Chrome session.**
> A fresh headless browser has no auth cookies and will receive HTTP 403 / login redirects.
> Stage 1 (CDP attach) is the only path that works for these sites.

---

## Pre-requisite: Start Chrome with remote debugging

Before running the orchestrator, open Chrome with the CDP port exposed:

```bash
# macOS
/Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome \
  --remote-debugging-port=9222 --no-first-run --no-default-browser-check 2>/dev/null &

# Verify CDP endpoint is up (wait a few seconds for Chrome to start)
curl -s http://localhost:9222/json/version | python3 -m json.tool
```

Then **log into Figma** (or any other auth-gated site) in that Chrome window before triggering the agent.

---

## Playwright capture flow

Use the `playwright-cli` binary directly (available in PATH via nvm). Two-stage flow:

### Stage 1 — Attach to running Chrome via CDP (≤ 10 s)

**Always use the `--cdp` flag with the explicit endpoint URL** — do NOT use `playwright-cli attach chrome` (that form requires a named Playwright session, not a CDP endpoint, and will fail with `connect ENOENT chrome`).

```bash
# Step 0: verify CDP endpoint exists before attaching
curl -s http://localhost:9222/json/version || echo "CDP_NOT_AVAILABLE"

# Step 1: attach via CDP
playwright-cli attach --cdp=http://localhost:9222
```

- **Timeout budget:** 10 seconds.
- **Success:** attached → run `playwright-cli goto <figma_url>`, then capture.
- **Failure / timeout for Figma:** write the `BROWSER_CAPTURE_UNAVAILABLE` notification (see [Figma attach-failure notification](#figma-attach-failure-notification) below) and **stop**. Do not proceed to Stage 2 — `playwright-cli open` cannot reach Figma. For non-auth-gated source families only, Stage 2 may be attempted.

### Stage 2 — Open new browser session (NOT for Figma)

```bash
playwright-cli open <public_url>
```

- Opens a new headless tab. **Forbidden for Figma URLs** — CloudFront blocks the anonymous browser with HTTP 403 and the agent must not fall back to this path.
- Only acceptable for genuinely public URLs from non-auth-gated source families.

### Figma attach-failure notification

When Stage 1 fails for a Figma URL, the agent must write the following block into `context/figma_metadata_<FEATURE_ID>.md` and stop:

```
## Screenshot Frames

*No screenshots captured — BROWSER_CAPTURE_UNAVAILABLE.*

Reason: <one-line cause from the attach error>.

To enable capture in a future run:
1. Quit Chrome, then relaunch with remote debugging enabled:
   /Applications/Google\ Chrome.app/Contents/MacOS/Google\ Chrome --remote-debugging-port=9222 --no-first-run
2. Sign in to Figma in that Chrome window and open the target URL once.
3. Re-run the orchestrator; the figma evidence agent will attach via CDP and capture frames.
```

The notification surfaces the failure to the user with concrete remediation steps. It is the only acceptable outcome of a Figma attach failure — no anonymous browser launch.

### Capture sequence (after attaching or opening)

```bash
playwright-cli goto <figma_url>      # navigate to target frame/page
playwright-cli snapshot              # capture accessibility snapshot (element refs)
playwright-cli screenshot            # full-page screenshot; embed description in artifact
```

Repeat `goto` + `snapshot` + `screenshot` for each major Figma frame/flow you can enumerate.
Embed textual descriptions of each screenshot directly in `figma_metadata_<FEATURE_ID>.md`.

> `playwright-cli` resolves via nvm PATH. If not found, try:
> `$(nvm which current | xargs dirname)/playwright-cli` (or `nvm exec node -- playwright-cli`).

---

## Decision Matrix

| Tool | Budget | On success | On failure (Figma URL) | On failure (non-Figma) |
|------|--------|-----------|------------------------|------------------------|
| `curl http://localhost:9222/json/version` | 2 s | proceed to attach | write `BROWSER_CAPTURE_UNAVAILABLE` notification and stop | log `CDP_NOT_AVAILABLE`, skip to Stage 2 |
| `playwright-cli attach --cdp=http://localhost:9222` | 10 s | goto + snapshot + screenshot | write `BROWSER_CAPTURE_UNAVAILABLE` notification and stop | log `CDP_ATTACH_FAILED`, try Stage 2 |
| `playwright-cli open <url>` | 30 s | snapshot + screenshot (public URLs only) | **forbidden for Figma** | log `BROWSER_CAPTURE_UNAVAILABLE` |

---

## Why this matters

- `playwright-cli attach chrome` (no `--cdp`) looks for a named Playwright browser session — it does **not** connect to a Chrome CDP endpoint and always fails with `connect ENOENT chrome`.
- `playwright-cli open <url>` starts a fresh unauthenticated browser — Figma blocks it with HTTP 403 at the CDN layer, so it is forbidden as a fallback for Figma URLs. Attempting it just wastes the time budget and produces no evidence.
- Only `playwright-cli attach --cdp=http://localhost:9222` reuses your existing authenticated Chrome session, making it the only viable path for auth-gated design tools.
- Without the pre-check (`curl`), a missing CDP endpoint causes a 10-second wait before failing — doing the curl first fails in <1 s.
- When attach fails for a Figma URL, the agent surfaces the failure to the user via the `BROWSER_CAPTURE_UNAVAILABLE` notification rather than retrying with an anonymous browser. This gives the user concrete remediation steps (relaunch Chrome with `--remote-debugging-port=9222`, log in, retry) instead of silently producing an empty artifact.
