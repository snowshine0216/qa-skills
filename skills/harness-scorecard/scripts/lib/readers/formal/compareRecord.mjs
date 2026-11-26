// formal/compare.json (formal-compare/v1, SPEC formal-integration "Contracts") → row facts. Pure. Hand-made per
// comparison: the arrows an older plan without a model exercises; frozen = a citing case existed at the old freeze.
// Arrows match the model's by from / step / to (formalArrows.mjs). Free text is scrubbed again (scrub.mjs).
import { scrubText } from '../../../../../qa-test-plan/scripts/lib/formal/scrub.mjs'
import { checked, countOrNull, instantOrNull, isObject, isText, nullable, textOrNull } from './recordChecks.mjs'

const isArrow = (a) => isObject(a) && isText(a.from) && isText(a.step) && isText(a.to)
  && typeof a.frozen === 'boolean' && textOrNull(nullable(a.cases)) && countOrNull(nullable(a.n))

const CHECKS = [
  ['at', instantOrNull, 'not an instant or null'],
  ['against', isText, 'required'],
  ['method', textOrNull, 'not text or null'],
  ['source', textOrNull, 'not text or null'],
  ['arrows', (v) => Array.isArray(v) && v.every(isArrow), 'not [{ from, step, to, cases, frozen }]'],
]

const arrowOf = (a) => ({ n: nullable(a.n), from: a.from, step: a.step, to: a.to, cases: nullable(a.cases), frozen: a.frozen })

export const compareFacts = (record, folder) => checked(record, 'formal-compare/v1', CHECKS, (r) => ({
  kind: 'compare', folder, against: r.against, at: nullable(r.at),
  method: scrubText(nullable(r.method)), source: scrubText(nullable(r.source)), arrows: r.arrows.map(arrowOf),
}))
