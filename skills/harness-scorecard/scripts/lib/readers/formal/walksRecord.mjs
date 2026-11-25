// formal/walks.json (formal-walks/v1, SPEC formal-integration "Contracts", written by qa-test-plan model-walks.mjs)
// → row facts. Pure. Unknown sizes stay null; a record that breaks the contract is refused, never guessed.
import { checked, countOrNull, counts, instantOrNull, isCount, isObject, isText, nullable, textOrNull } from './recordChecks.mjs'

const TARGETS = ['cases', 'all']
const isFixture = (f) => isObject(f) && isText(f.path) && typeof f.value === 'string'
const isStep = (s) => isObject(s) && isText(s.step) && isText(s.to) && typeof s.arrow === 'boolean'
  && typeof s.newArrow === 'boolean' && textOrNull(nullable(s.case))
const isWalk = (w) => isObject(w) && isText(w.id) && textOrNull(nullable(w.start))
  && (w.fixture === undefined || (Array.isArray(w.fixture) && w.fixture.every(isFixture)))
  && Array.isArray(w.steps) && w.steps.every(isStep)
const isArrow = (a) => isObject(a) && isText(a.from) && isText(a.step) && isText(a.to)

const CHECKS = [
  ['at', instantOrNull, 'not an instant or null'],
  ['module', textOrNull, 'not text or null'],
  ['target', (v) => v === null || TARGETS.includes(v), 'not cases, all or null'],
  ...counts(['maxSteps', 'graphStates', 'targetArrows', 'coveredArrows']),
  ['coveredArrows', (v, r) => v === null || !isCount(r.targetArrows) || v <= r.targetArrows, 'more than targetArrows'],
  ['walks', (v) => Array.isArray(v) && v.every(isWalk), 'not [{ id, fixture, start, steps }]'],
  ['uncovered', (v) => v === null || (Array.isArray(v) && v.every(isArrow)), 'not [{ from, step, to }]'],
]

const stepOf = (s) => ({ step: s.step, to: s.to, arrow: s.arrow, newArrow: s.newArrow, case: nullable(s.case) })
const walkOf = (w) => ({
  id: w.id, fixture: (w.fixture ?? []).map((f) => ({ path: f.path, value: f.value })), start: nullable(w.start), steps: w.steps.map(stepOf),
})

export const walksFacts = (record, folder) => checked(record, 'formal-walks/v1', CHECKS, (r) => ({
  kind: 'walks', folder, at: nullable(r.at), module: nullable(r.module), target: nullable(r.target), maxSteps: nullable(r.maxSteps),
  graphStates: nullable(r.graphStates), targetArrows: nullable(r.targetArrows), coveredArrows: nullable(r.coveredArrows),
  walks: r.walks.map(walkOf), uncovered: (r.uncovered ?? []).map((a) => ({ from: a.from, step: a.step, to: a.to })),
}))
