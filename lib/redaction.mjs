// lib/redaction.mjs
//
// Shared redaction for text that gets PERSISTED as evidence. Pure; no I/O.
//
// This lived in skills/qa-browser-test/scripts/lib/defectFingerprint.mjs, where three
// callers (defectTriage, reproReportBuilder, checkJournal) already relied on it. It moved
// here so lib/ code can reach it too without importing across the lib/ -> skills/ boundary:
// lib/strategy-test/staleReport.mjs persists an executor-authored review artifact and was
// gating on `containsSecret` alone, which only knows five header/token shapes and misses
// URL-borne credentials, internal hostnames and lab IPs entirely.
//
// defectFingerprint.mjs re-exports both functions, so every existing import site keeps
// working unchanged and there is still exactly one implementation.

const REDACTIONS = [
  // password / pass / pwd query params or key=value
  [/\b(pass(?:word)?|pwd)=[^&\s"']+/gi, '$1=[REDACTED]'],
  // session/auth tokens carried as URL query params (MSTR ?authToken=...). Amendment B:
  // matched in addition to the header form below, which only catches `key: value`.
  [/\b(authToken|auth_token|token)=[^&\s"']+/gi, '$1=[REDACTED]'],
  // bearer / authorization tokens
  [/\bBearer\s+[A-Za-z0-9._~+/-]+=*/g, 'Bearer [REDACTED]'],
  [/\b(authorization|x-mstr-authtoken|cookie)\s*:\s*[^\r\n]+/gi, '$1: [REDACTED]'],
  // internal lab hostnames (e.g. tec-l-1183620.labs.microstrategy.com)
  [/\b[\w-]+\.labs\.microstrategy\.com\b/gi, '[REDACTED_HOST]'],
  // bare internal IPv4 (10.x / 192.168.x)
  [/\b(?:10|192\.168)(?:\.\d{1,3}){2,3}\b/g, '[REDACTED_IP]'],
]

export function redactEvidence(text) {
  if (typeof text !== 'string') return text
  return REDACTIONS.reduce((acc, [re, repl]) => acc.replace(re, repl), text)
}

// Pure: deep-map redactEvidence over every string in a structured evidence object.
// Nit #3: redactEvidence(object) silently returns the same object ref unredacted; the
// persistence path must map it over each nested string field. Returns a NEW value;
// never mutates the input. Arrays and nested objects are recursed; non-strings pass through.
export function redactEvidenceObject(value) {
  if (typeof value === 'string') return redactEvidence(value)
  if (Array.isArray(value)) return value.map((v) => redactEvidenceObject(v))
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redactEvidenceObject(v)]))
  }
  return value
}
