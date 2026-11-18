// Console excerpts for Cases: line slicing, redaction and a byte cap. Pure.
// Redaction removes secrets only: key=value passwords/tokens (camel-case keys
// such as `webServerPassword=` included, which lib/redaction.mjs misses), bearer
// and authorization headers, and URL-embedded credentials (`scheme://user:pw@`).
// Hosts and lab IPs are kept: the Spectre link in a failure message is evidence,
// and the Case (data root only) already carries the base URL.

export const EXCERPT_MAX_BYTES = 4096
export const MESSAGE_MAX_CHARS = 500

const REDACTIONS = Object.freeze([
  [/([\w.-]*(?:password|passwd|pwd|secret))=[^\s&"']+/gi, '$1=[REDACTED]'],
  [/\b(authToken|auth_token|token)=[^&\s"']+/gi, '$1=[REDACTED]'],
  [/\bBearer\s+[A-Za-z0-9._~+/-]+=*/g, 'Bearer [REDACTED]'],
  [/\b(authorization|x-mstr-authtoken|cookie)\s*:\s*[^\r\n]+/gi, '$1: [REDACTED]'],
  [/(\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@]+):[^\s@/]+@/gi, '$1:[REDACTED]@'],
])

export const redactConsoleText = (text) =>
  REDACTIONS.reduce((acc, [re, replacement]) => acc.replace(re, replacement), String(text ?? ''))

/** 1-based inclusive line range of `text`. */
export const sliceLines = (text, from, to) =>
  String(text ?? '').split(/\r?\n/).slice(Math.max(0, from - 1), Math.max(0, to)).join('\n')

/** At most `max` UTF-8 bytes, never splitting a character. */
export const capBytes = (text, max) => {
  const buf = Buffer.from(text, 'utf8')
  if (buf.length <= max) return text
  const cut = buf.subarray(0, max).toString('utf8')
  return cut.endsWith('�') ? cut.replace(/�+$/, '') : cut
}

/** Redacted, capped excerpt of console lines `from`..`to`. */
export const excerptOf = (text, from, to) => capBytes(redactConsoleText(sliceLines(text, from, to)), EXCERPT_MAX_BYTES)

/** Redacted, capped excerpt of several 1-based inclusive line ranges, joined by a `…` line. */
export const excerptOfRanges = (text, ranges) =>
  capBytes(redactConsoleText(ranges.map((r) => sliceLines(text, r.from, r.to)).join('\n…\n')), EXCERPT_MAX_BYTES)

/** Redacted attempt message, at most 500 characters. */
export const messageOf = (text) => redactConsoleText(text).slice(0, MESSAGE_MAX_CHARS)
