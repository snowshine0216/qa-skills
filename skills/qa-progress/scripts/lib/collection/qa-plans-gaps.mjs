import { digestBytes } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { assertSafeContent } from '../../../../../lib/q4-workflow/evidence/safety.mjs'

// Only these string fields cross the malformed-run boundary. Never spread the
// reader entry: paths, diagnostics and future reader metadata are untrusted.
const TEXT_FIELDS = {
  sourcePath: value => typeof value === 'string' ? `sha256:${digestBytes(value)}` : 'Skipped run path unavailable.',
  error: value => typeof value === 'string'
    ? 'Skipped run diagnostic omitted because it contains unsafe content.'
    : 'Skipped run diagnostic unavailable.',
}

function safeText(value, fallback) {
  if (typeof value !== 'string') return fallback(value)
  try {
    assertSafeContent(value)
    return value
  } catch (cause) {
    if (cause.message !== 'UNSAFE_CONTENT') throw cause
    return fallback(value)
  }
}

// Project, type-check and screen the entire emitted gap through one boundary.
// The final guard also checks keys and generated references with the store's
// unchanged policy; safe metadata survives beside any omitted unsafe field.
export function malformedRunGap(entry) {
  const gap = { code: 'run-malformed', ...Object.fromEntries(Object.entries(TEXT_FIELDS)
    .map(([key, fallback]) => [key, safeText(entry?.[key], fallback)])) }
  assertSafeContent(gap)
  return gap
}
