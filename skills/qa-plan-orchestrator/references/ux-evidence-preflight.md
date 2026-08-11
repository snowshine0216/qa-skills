# UX Evidence Pre-flight

> **Access model: ADR 0026** — the orchestrator never launches or attaches to a
> debug-port browser of its own. It first uses Codex's integrated in-app browser, which
> retains the user's authorization, then reuses the operator's already-authenticated Chrome
> through the `claude-in-chrome` MCP, or opens a browser and asks the operator to log in.
> The login-wall markers below were **verified 2026-07-10** against the live URL
> `figma.com/design/6LPtH1nTu6VtmdencRGPLu/Report-Enhancements-2026-Q3` (a BCIN-class design
> deep link) and are transport-independent, so they survive that change unaltered.

## Phase-0.5 preflight gate (reuse-first)

Runs before the Phase 1 figma step. When `--figma-frames-dir` supplies a valid local PNG
set, the orchestrator copies and hash-binds those files into the current run, writes
`context/figma_frames_manifest_<KEY>.json`, records reason `provided_local_frames`, and
does not dispatch either a live Figma probe or a Figma evidence agent. Every UX claim in
the resulting metadata/design-contract artifacts must cite one or more manifest PNG
basenames; a directory path or an uncited visual assertion is not evidence.

Without supplied local frames, the live gate runs **only when `--figma-url` is present** — no link → no
gate, no halt, no provisional state. Access is tiered (reuse an authenticated browser
first); the authentication check is shared by all tiers. Only when a link **was** supplied
and neither tier reaches an authenticated page → `HALT_UX_PREFLIGHT`, exit 3,
tier-appropriate remediation (or `--allow-provisional-ux`).

### The probe is an agent, not a script

Phase 0.5 is a deterministic script step, and the chrome MCP is an agent-side tool — a
script cannot call it. So `uxAccessProbe.mjs` **dispatches a probe subagent**
(`buildUxAccessProbePrompt`) and reads back a marker JSON at
`<runDir>/ux_access_probe_<featureId>.json`. Under `SPAWN_BRIDGE=orchestrator` the dispatch
is relayed as `SPAWN_MANIFEST` and the decision is taken on the `--resume` pass.

The probe agent reports **raw markers only** — it never decides "authenticated". The pure
`decidePreflight` (`uxPreflight.mjs`) is the single judge, so the agent cannot talk its way
past the gate.

Two properties of the artifact are load-bearing:

- **Single-use.** It is archived away the instant it is read, before the decision. Otherwise
  `runSingleAgent`'s readiness check would re-read it on every later `--resume` and re-halt
  forever, even after the operator logged in.
- **Never under `context/`.** `context/` is the evidence scope (every file in it is hashed
  into the refine evidence manifest, and it is where the `/figma/i` arrival family matches),
  so the probe lives at the run-dir root instead.

### Tier 1 — use the authenticated Codex in-app browser (preferred, zero-friction)

Use Codex's integrated in-app browser first. It retains the user's existing authorization,
so it avoids a repeated Figma login: navigate to `<figma-url>` and evaluate the authentication
check below. If the in-app browser is unavailable, cannot load the page, or reaches a login
wall, continue immediately to Tier 2; do not retry it or ask the operator to log in there.

### Tier 2 — reuse a logged-in Chrome via MCP (fallback)

If the `claude-in-chrome` extension is connected to an already-authenticated Chrome, drive
it directly: `list_connected_browsers` → `select_browser` / `switch_browser` →
`navigate <figma-url>` → authentication check (below). Verified 2026-07-10: the target URL
stayed on `/design/…` with a live `<canvas>` and no login-wall markers. This is the common
case — the operator's everyday Chrome is usually already signed into Figma — so try it first.

> **Known cost.** MCP chrome tools can block for ~300 s when the extension/daemon is absent.
> The probe prompt therefore calls `list_connected_browsers` **at most once** and falls
> through to Tier 3 on any error. Set `FQPO_UX_TIER=browser` to skip both reuse tiers and
> use the manual-login fallback directly.

### Tier 3 — open a browser and log in by hand (last fallback)

```bash
playwright-cli -s=qa-ux open '<figma-url>' --headed --persistent --profile="${QA_SKILLS_HOME:-$HOME/.qa-skills}/ux-browser-profile"
```

- **`--headed`** — the operator has to be able to type in the window.
- **`--persistent --profile=…`** — the login must survive into the `--resume` run. The
  profile lives outside the repo (it holds Figma auth cookies) and is shared across features,
  so one login serves them all.

A first-time profile has no Figma cookies, so the `/email_only` login wall is **guaranteed** —
expected, not a failure: **log into Figma in that window, then re-run with `--resume`.** On
resume a fresh probe reuses the profile, stays on `/design/…`, and passes.

### Authentication check — negative login-wall markers (all tiers; editable when Figma's UI drifts)

The probe reports `pathname`, `hasEmailInput`, and the first 400 chars of `bodyText`;
`evaluateAuthMarkers` scores them:

```js
() => {
  const q = (s) => !!document.querySelector(s);
  return { pathname: location.pathname, hasEmailInput: q('input[type=email]'), bodyText: (document.body?.innerText || '').slice(0, 400) }
}
```

A page is authenticated iff `pathname` is inside `/(design|file|board|proto|slides)/` **and**
no wall marker fires (`/(login|email_only|logout)/` in the path, an email input, or the body
text "Log in to Figma to continue").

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

### An unauthenticated page is never evidence

Reaching a login wall is a **reached page**, reported with real markers — not a failure. The
halt renderer needs that distinction: "reached but walled" (someone must log in) and "never
reached" (no browser at all) have different remediations, and collapsing them sends operators
to the wrong one forever. What is forbidden is *capturing* such a page: never screenshot it,
never describe it as the design, never report it as authenticated.

## Capture flow (Phase 1, after the gate passes)

Reuse the session the gate verified — first the Codex in-app browser, otherwise the operator's
Chrome via MCP, or the `-s=qa-ux` playwright-cli session on its persistent profile:

```bash
playwright-cli -s=qa-ux goto <figma_url>   # navigate to target frame/page
playwright-cli -s=qa-ux snapshot           # accessibility snapshot (element refs)
playwright-cli -s=qa-ux screenshot         # full-page screenshot
```

Repeat `goto` + `snapshot` + `screenshot` for each major Figma frame/flow you can enumerate.
Embed textual descriptions of each screenshot directly in `figma_metadata_<FEATURE_ID>.md`.

> `playwright-cli` resolves via nvm PATH. If not found, try:
> `$(nvm which current | xargs dirname)/playwright-cli` (or `nvm exec node -- playwright-cli`).

---

## Refine leg (--refine mirrors the phase-0.5 gate)

> ADR-0016: `docs/adr/0016-refine-mirrors-phase-0-5-ux-gate-figma-pending-cleared-on-arrival.md`
> (its "live CDP probe" fallback is superseded by ADR 0026's tiers; the gate's shape is
> unchanged). Item spec: `docs/2026-07-12-oracle-recall-refine-gate/items/001-spec.md`.

`--refine` (`skills/qa-plan-orchestrator/scripts/lib/refine.mjs`, `runRefine`) has its own
**step 0.5 UX-evidence gate** (`refineUxGate.mjs`, `runRefineUxGate`) — placed strictly after the
parse-lint gate (`parseLintBaseline` → `HALT_REFINE_PARSE`, exit 4) and strictly before the
evidence-hash no-op gate (`isRefineNoop` → `REFINE_NOOP`, exit 0). It reuses the exact phase-0.5
practice above rather than a bespoke refine-only check: the same `probeUxAccess` /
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
themselves in their own already-authenticated Chrome satisfies the gate with zero live session.

### No arrival → falls back to the phase-0.5 practice above

On no arrival, the gate calls `probeUxAccess(task.seed_figma_url, runDir, featureId, { phaseId: 'refine' })`
then `decidePreflight` exactly as phase 0.5 does, with three outcomes:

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

## Environment knobs

| Variable | Effect |
|---|---|
| `FQPO_ALLOW_PROVISIONAL_UX=true` | Stand the halt down; stamp `figma-pending` and finalize a PROVISIONAL plan. |
| `FQPO_UX_TIER=browser` | Skip Tier 1 and Tier 2 (no in-app or Chrome reuse attempt) — use the persistent manual-login browser directly. |
| `QA_SKILLS_HOME` | Root for the Tier-2 browser profile (`<home>/ux-browser-profile`); defaults to `~/.qa-skills`. |
