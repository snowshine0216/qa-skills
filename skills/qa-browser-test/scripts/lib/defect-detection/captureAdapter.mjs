// skills/qa-browser-test/scripts/lib/defect-detection/captureAdapter.mjs
// Pure live-capability adapter. Maps the structured playwright-cli page.on capture
// ({ consoleEvents[], networkEvents[] }) into the ErrorSignal shape consumed by the
// C3 detection logic (see errorSignal.mjs). No I/O.
//
// Source of truth = structured run-code / page.on path, NOT CLI text-parsing:
//   - ts is stamped from capture-order index (deterministic).
//   - requestfailed -> status: null (never 0).
//   - network level inferred from status>=400 / requestfailed; success/info filtered.
//   - console "Failed to load resource ..." resource-error echoes are dropped
//     (Amendment A, option b: trust the network channel) — applied in Task 3.

// Pure: tolerate the playwright-cli `--raw run-code` double-encoding. The fixture is a
// JSON *string* whose payload is itself JSON. Parse once; if the result is still a
// string, parse again. Single-encoded input passes straight through.
export function parseStructuredCapture(raw) {
  try {
    const once = typeof raw === 'string' ? JSON.parse(raw) : raw
    return typeof once === 'string' ? JSON.parse(once) : once
  } catch (err) {
    throw new Error(`parseStructuredCapture: not valid (double-encoded) JSON: ${err.message}`)
  }
}

// Pure: console event -> ErrorSignal. pageerror has no url/location.
function consoleSignal(ev, ts) {
  if (ev.kind === 'pageerror') {
    return { channel: 'console', level: 'error', url: '', status: null, message: ev.text ?? '', ts }
  }
  return {
    channel: 'console',
    level: ev.type === 'warning' ? 'warning' : 'error',
    url: ev.url ?? '',
    status: null,
    message: ev.text ?? '',
    ts,
  }
}

// Pure: network event -> ErrorSignal | null. Only failures are emitted as signals.
// requestfailed -> status:null, level error. requestfinished status>=400 -> level error.
// status<400 -> null (success/info network noise is filtered, not defected).
function networkSignal(ev, ts) {
  if (ev.kind === 'requestfailed') {
    return { channel: 'network', level: 'error', url: ev.url ?? '', status: null, message: ev.failure ?? '', ts }
  }
  const status = typeof ev.status === 'number' ? ev.status : null
  if (status != null && status >= 400) {
    return { channel: 'network', level: 'error', url: ev.url ?? '', status, message: ev.statusText ?? `HTTP ${status}`, ts }
  }
  return null
}

// Pure: a console "Failed to load resource ..." line is a redundant echo of a network
// event (Amendment A, option b). Drop it and trust the network channel, which carries
// the authoritative numeric status (or null for refused). Matches Chromium's exact prose.
function isResourceLoadEcho(ev) {
  return ev.kind === 'console' && /^Failed to load resource:/i.test(ev.text ?? '')
}

// Pure: only error-channel console events become signals. A `pageerror` is always an
// uncaught exception; a `console` event qualifies only when its type is error or warning.
// console.log / .info / .debug / .trace are NOT error-channel signals and are dropped
// (else a benign info log would surface as a level:'error' defect candidate).
function isErrorChannelConsole(ev) {
  if (ev.kind === 'pageerror') return true
  return ev.kind === 'console' && (ev.type === 'error' || ev.type === 'warning')
}

// Pure: normalize a parsed capture into ErrorSignal[]. ts is the global capture-order
// index: console events first (0..c-1), then network events (c..c+n-1). Deterministic.
export function normalizeCapture(capture, _opts = {}) {
  const consoleEvents = capture?.consoleEvents ?? []
  const networkEvents = capture?.networkEvents ?? []
  const consoleSignals = consoleEvents
    .map((ev, i) => (isErrorChannelConsole(ev) && !isResourceLoadEcho(ev) ? consoleSignal(ev, i) : null))
    .filter((s) => s !== null)
  const base = consoleEvents.length
  const networkSignals = networkEvents
    .map((ev, i) => networkSignal(ev, base + i))
    .filter((s) => s !== null)
  return [...consoleSignals, ...networkSignals]
}

// Pure: decide whether C3 can run. Records the CLI version into run.json (caller's job)
// and disables C3 — never silently — when a required channel or the version is absent.
// (§6.4 / §8: "CLI lacks console/network -> C3 disabled; reported.")
export function decideCaptureCapability({ cliVersion, channels }) {
  const ch = channels ?? {}
  if (!cliVersion) {
    return { c3Enabled: false, cliVersion: cliVersion ?? null, channels: ch, reason: 'playwright-cli version unknown — C3 disabled' }
  }
  const missing = ['console', 'network'].filter((k) => !ch[k])
  if (missing.length > 0) {
    return { c3Enabled: false, cliVersion, channels: ch, reason: `capture channel(s) unavailable: ${missing.join(', ')} — C3 disabled` }
  }
  return { c3Enabled: true, cliVersion, channels: ch, reason: null }
}
