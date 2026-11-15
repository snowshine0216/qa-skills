// Hand-repro verdict normalization (SPEC-grok-pipeline-reader "Verdict normalization"). Pure.
// Input: the Result cell plus an optional class cell ("Class", "Classification",
// "Product vs script", "Regression vs script/env", "Verdict"). Unknown → quarantine, never a guess.
const clean = (text) => String(text ?? '').replace(/\*\*|`/g, '').trim()

// First of product | script | env mentioned in the class cell decides it.
const classOf = (cell) => {
  const match = clean(cell).toLowerCase().match(/\b(product|script|env)\b/)
  return match ? match[1] : null
}

// Order matters: BLOCKED / INCONCLUSIVE only count as the leading word ("FAIL PRODUCT
// (link-drill blocked)" is a product verdict); ENV HOLD counts anywhere ("PRODUCT/ENV HOLD").
const RULES = [
  { test: (r) => /^SKIP(PED_KNOWN)?\b/i.test(r), verdict: 'known' },
  { test: (r) => /\bENV HOLD\b/i.test(r) || /^(BLOCKED|INCONCLUSIVE)\b/i.test(r), verdict: 'fallback' },
  { test: (r) => /^(FAIL )?PRODUCT\b/i.test(r), verdict: 'product' },
  { test: (r) => /^PASS\b/i.test(r), verdict: 'hand-pass' },
]

const failVerdict = (cls) => {
  if (cls === 'product') return { ok: true, verdict: 'product' }
  if (cls === 'script' || cls === 'env') return { ok: true, verdict: 'hand-pass' }
  return { ok: false, reason: 'AMBIGUOUS_FAIL' }
}

export const normalizeVerdict = (resultCell, classCell = '') => {
  const result = clean(resultCell)
  const rule = RULES.find((r) => r.test(result))
  if (rule) return { ok: true, verdict: rule.verdict }
  if (/^FAIL\b/i.test(result)) return failVerdict(classOf(classCell))
  return { ok: false, reason: 'UNKNOWN_VERDICT' }
}

// A verdict written as a class only ("SCRIPT — …", "real wait (script)", "ENV HOLD"): verdict
// words first, then the first of product | script | env. Script or env = the hand check passed.
export const classVerdict = (text) => {
  const direct = normalizeVerdict(text)
  if (direct.ok) return direct
  const cls = classOf(text)
  if (cls === 'product') return { ok: true, verdict: 'product' }
  return cls ? { ok: true, verdict: 'hand-pass' } : { ok: false, reason: 'UNKNOWN_VERDICT' }
}

const REASONS = [
  ['credentials', /credential|password|login|\bauth/],
  ['fixture', /fixture/],
  ['sandbox', /sandbox|eperm|launch/],
  ['owner-stop', /\bstop\b/],
  ['env', /env hold|environment|\benv\b|unreachable|\bdown\b/],
]

export const fallbackReason = (resultCell, notes = '') => {
  const result = clean(resultCell)
  if (/^INCONCLUSIVE\b/i.test(result)) return 'inconclusive'
  const text = `${result} ${clean(notes)}`.toLowerCase()
  return (REASONS.find(([, pattern]) => pattern.test(text)) ?? ['other'])[0]
}
