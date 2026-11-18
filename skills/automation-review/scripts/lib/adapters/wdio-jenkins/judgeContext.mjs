// judgeContext(case, sources): bounded prompt sections for the judge. Pure.
// `sources` maps a saved spec-source file (evidence/_spec/<sha8>/<path>, as in
// case.specRefs) to its text; the caller reads those files at the I/O edge. Source text has
// every inline login / credential password literal masked (credentialScrub.mjs).
import { CASE_FIELD_PATHS, isResolved, isSecret } from '../../../../../../lib/qa-review/index.mjs'
import { scrubCredentialLiterals } from './credentialScrub.mjs'
import { HELPER_MAX, HELPER_MAX_LINES, IT_MAX_LINES } from './resolve/refs.mjs'

const BODY_MAX_CHARS = 12_000

const at = (obj, path) => path.split('.').reduce((v, key) => (v == null ? undefined : v[key]), obj)
const cap = (s) => (s.length > BODY_MAX_CHARS ? `${s.slice(0, BODY_MAX_CHARS)}\n… (cut)` : s)
const section = (title, body) => ({ title, body: cap(body) })

const numbered = (text, from, to, maxLines) => {
  const last = Math.min(to, from + maxLines - 1)
  return text.split('\n').slice(from - 1, last).map((line, i) => `${from + i} | ${line}`).join('\n')
}

const sourceSection = (label, ref, sources, maxLines) => {
  const text = sources?.[ref?.file]
  if (typeof text !== 'string') return []
  const to = Math.min(ref.to, ref.from + maxLines - 1)
  return [section(`${label} (${ref.path}:L${ref.from}-L${to})`, numbered(scrubCredentialLiterals(text), ref.from, ref.to, maxLines))]
}

const valueText = (f) => {
  if (isSecret(f)) return '(secret)'
  return Array.isArray(f.value) ? f.value.join('; ') : String(f.value)
}

const fieldLines = (kase) => {
  const fields = CASE_FIELD_PATHS.map((path) => ({ path, f: at(kase, path) })).filter(({ f }) => f && typeof f === 'object')
  return {
    resolved: fields.filter(({ f }) => isResolved(f)).map(({ path, f }) => `${path}: ${valueText(f)} [${f.source}]`),
    unresolved: fields.filter(({ f }) => !isResolved(f) && f.unresolved).map(({ path, f }) => `${path}: ${f.unresolved}`),
  }
}

/** @returns {{ title: string, body: string }[]} */
export const judgeContext = (kase, sources = {}) => {
  const refs = kase.specRefs ?? null
  const lines = fieldLines(kase)
  return [
    section('Console excerpt', kase.excerpt ?? ''),
    section('Attempts', (kase.attempts ?? []).map((a) => `run_${a.n}: ${a.outcome} — ${a.message}`).join('\n')),
    ...((kase.signals ?? []).length > 0 ? [section('Signals', kase.signals.map((s) => `${s.id} (${s.evidence})`).join('\n'))] : []),
    ...sourceSection('it block', refs?.itBlock, sources, IT_MAX_LINES),
    ...(refs?.helpers ?? []).slice(0, HELPER_MAX).flatMap((h) => sourceSection(`Helper ${h.fn}`, h, sources, HELPER_MAX_LINES)),
    section('Resolved fields', lines.resolved.join('\n')),
    section('Unresolved fields', lines.unresolved.join('\n')),
  ]
}
