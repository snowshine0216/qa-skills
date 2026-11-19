// Judges never see the raw console. Pure. After a console's cases are built, every secret
// value known for the job (each case's spec password, the console's CI and web-server
// passwords) is collected; the redacted copy of the console is the console redactor plus
// those values (excerpt.mjs redactConsole), saved by the I/O edge as
// evidence/_consoles/<job>_<n>.redacted.txt. Each case's console-excerpt evidence entry points
// at that copy (its sha256), and its excerpt, attempt messages and actual are scrubbed of the
// same values. The raw console stays on disk for re-extraction but no case references it.
import { createHash } from 'node:crypto'
import { isResolved, isSecret } from '../../../../../../lib/qa-review/index.mjs'
import { EXCERPT_MAX_BYTES, capBytes, redactConsole, redactSecrets } from './excerpt.mjs'

const ACCOUNT_SECRETS = Object.freeze(['password', 'ciPassword', 'webServerPassword'])

const sha256 = (text) => createHash('sha256').update(text).digest('hex')

/** `evidence/_consoles/<job>_<n>.txt` → `evidence/_consoles/<job>_<n>.redacted.txt`. */
export const redactedConsoleFile = (consolePath) => `${consolePath.replace(/\.txt$/, '')}.redacted.txt`

const accountSecrets = (kase) => ACCOUNT_SECRETS.map((key) => kase.account?.[key])
  .filter((f) => isResolved(f) && isSecret(f) && typeof f.value === 'string')
  .map((f) => f.value)

/** Every secret value on the job's cases, once each. */
export const jobSecrets = (cases) => [...new Set(cases.flatMap(accountSecrets))]

/** The redacted copy of a gathered console, or null when no console text was saved. */
export const redactedConsoleOf = (raw, secrets) => (raw.consolePath && typeof raw.consoleText === 'string'
  ? { path: redactedConsoleFile(raw.consolePath), text: redactConsole(raw.consoleText, secrets) }
  : null)

const scrubActual = (actual, secrets) => (isResolved(actual) && typeof actual.value === 'string'
  ? { ...actual, value: redactSecrets(actual.value, secrets) } : actual)

const scrubCase = (kase, secrets, entry) => ({
  ...kase,
  excerpt: capBytes(redactSecrets(kase.excerpt, secrets), EXCERPT_MAX_BYTES),
  attempts: (kase.attempts ?? []).map((a) => ({ ...a, message: redactSecrets(a.message, secrets) })),
  actual: scrubActual(kase.actual, secrets),
  evidence: [...(entry ? [entry] : []), ...(kase.evidence ?? []).filter((e) => e.kind !== 'console-excerpt')],
})

/**
 * @param cases the cases extracted from one console; raw = its gathered RawFailure; build = buildLinks(raw.build)
 * @returns {{ cases, console: { path, text } | null }} console = the redacted copy the I/O edge writes
 */
export const withRedactedConsole = (cases, raw, build) => {
  const secrets = jobSecrets(cases)
  const redacted = redactedConsoleOf(raw, secrets)
  const entry = redacted && { kind: 'console-excerpt', path: redacted.path, url: build.consoleTextUrl, sha256: sha256(redacted.text) }
  return { cases: cases.map((kase) => scrubCase(kase, secrets, entry)), console: redacted }
}
