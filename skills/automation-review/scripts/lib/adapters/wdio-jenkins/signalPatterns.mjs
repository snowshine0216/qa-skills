// Line detectors for the failure signals (SPEC-wdio-jenkins-adapter "Signals"). Pure.
// Each detector takes the Case's own `{ text, line }` lines (worker prefix stripped)
// and returns the first matching line number, or null.

// One test per line-level signal. Precision notes:
//   assertion-data: Jasmine's "Expected X to equal|be|contain Y" is matched case-sensitively
//   timeout: never the git `# timeout=10` option
//   npm-install-failed: install error codes only; `npm ERR! code ELIFECYCLE` is `npm run` failing
//   worker-crash: the crash marker T5a puts in an attempt message, or V8's FATAL ERROR line
const re = (pattern) => (text) => pattern.test(text)
const any = (...tests) => (text) => tests.some((t) => t(text))

export const LINE_SIGNALS = Object.freeze({
  'invalid-selector': re(/is not a valid selector/i),
  'element-not-found': re(/Can't call \S+ on element|element wasn't found|still not (?:displayed|existing|clickable|enabled)\b/),
  'stale-element': re(/stale element reference|StaleElementReferenceError|not attached to the page document/i),
  'error-dialog': re(/Unexpected error dialog(?:ue)?\b/i),
  'screenshot-mismatch': re(/doesn't match the baseline/),
  'assertion-data': any(
    re(/\bexpected\b.*\binstead we have\b|\bshould contain exactly\b|\btoEqual\b/i),
    re(/\bExpected .+ to (?:equal|be|contain)\b/),
  ),
  'type-error': re(/\bTypeError\b/),
  timeout: re(/\bTimeoutError\b|\btimed out\b|\bTimeout of \d+\s*ms exceeded|\bScript timeout\b/i),
  'trigger-failed': re(/Failed to trigger\b/),
  'npm-install-failed': re(/^(?:\+\s*)?npm (?:ERR!|error) (?:code (?:E404|ERESOLVE|EINTEGRITY|ETARGET|ECONNRESET|ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ETIMEDOUT)\b|network\b|notarget\b|404 Not Found|While resolving)/),
  'worker-crash': re(/worker crashed during this test|^FATAL ERROR:/),
})

export const firstLine = (lines, test) => lines.find((l) => test(l.text))?.line ?? null

/** First line matching a line-level signal, or null. */
export const findLineSignal = (id, lines) => firstLine(lines, LINE_SIGNALS[id])

const DIAG_HEADER = /^\[DiagTrace\] Failed requests:?\s*$/
const DIAG_REQUEST = /^\s+\S{0,4}\s*https?:\/\/\S+\s+→\s+(\d{3})\b/

// A request line counts only inside a `[DiagTrace] Failed requests:` block (header,
// then contiguous request lines). A bare 500 anywhere else does not.
export const findApi5xx = (lines) =>
  lines.reduce(
    (acc, { text, line }) => {
      if (acc.hit !== null) return acc
      if (DIAG_HEADER.test(text)) return { inBlock: true, hit: null }
      const request = DIAG_REQUEST.exec(text)
      if (!acc.inBlock || !request) return { inBlock: false, hit: null }
      return { inBlock: true, hit: request[1].startsWith('5') ? line : null }
    },
    { inBlock: false, hit: null },
  ).hit

const NETWORK = /\b(?:ECONNREFUSED|ENOTFOUND|ETIMEDOUT)\b/

// Package registries are install noise (npm-install-failed's business), never the product environment.
const PACKAGE_REGISTRY = /registry\.npmjs\.org|registry\.yarnpkg\.com|artifactory|nexus/i

/**
 * ECONNREFUSED / ENOTFOUND / ETIMEDOUT on the case's own lines, whatever the host: real consoles name an
 * IP:port or no host at all (owner 2026-11-18, option b). `baseUrl` is kept in the signature for callers.
 */
export const findNetwork = (lines, _baseUrl) =>
  firstLine(lines, (text) => NETWORK.test(text) && !PACKAGE_REGISTRY.test(text))
