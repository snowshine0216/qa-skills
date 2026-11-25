// The coverage heatmap's data (SPEC formal-integration S3). Pure: a plan's coverage.md arrows (arrow row facts)
// and its optional formal-compare/v1 facts → rows (From states in reading order) × columns (steps), each cell the
// arrows (by n) it holds, each arrow's status, row and column totals and the summary tiles. With a comparison the
// old plan is read two ways: at its freeze (compare.frozen) and final; an arrow is covered by both plans, the
// model plan only, the old plan only, or neither. Without one an arrow is just covered or not tested.
import { compareStates } from './formalStates.mjs'

const COMPARED = ['both', 'model', 'old', 'neither']
const PLAIN = ['covered', 'not-tested']
const keyOf = (a) => `${a.from}\u0000${a.step}\u0000${a.to}`
const unique = (list) => [...new Set(list)]

const comparedStatus = (covered, old) => (covered ? (old ? 'both' : 'model') : (old ? 'old' : 'neither'))

const statusOf = (arrow, old, compared) => {
  const covered = arrow.cases.length > 0
  if (!compared) return { plain: covered ? 'covered' : 'not-tested' }
  return { frozen: comparedStatus(covered, old?.frozen === true), final: comparedStatus(covered, Boolean(old)) }
}

const countsOf = (arrows, mode, keys) => Object.fromEntries(keys.map((k) => [k, arrows.filter((a) => a.status[mode] === k).length]))
const totalsOf = (arrows, modes, keys) => Object.fromEntries(modes.map((m) => [m, countsOf(arrows, m, keys)]))

const tileOf = (counts, total, compared) => (compared
  ? { arrows: total, model: counts.both + counts.model, old: counts.both + counts.old, both: counts.both, neither: counts.neither }
  : { arrows: total, ...counts })

const gridOf = (arrows, modes, keys) => {
  const froms = unique(arrows.map((a) => a.from)).sort(compareStates)
  const steps = unique(arrows.map((a) => a.step)).sort((a, b) => a.localeCompare(b))
  const rows = froms.map((from) => {
    const mine = arrows.filter((a) => a.from === from)
    return { from, cells: steps.map((step) => mine.filter((a) => a.step === step).map((a) => a.n)), totals: totalsOf(mine, modes, keys) }
  })
  const columns = steps.map((step) => ({ step, totals: totalsOf(arrows.filter((a) => a.step === step), modes, keys) }))
  return { rows, columns }
}

// arrowFacts: [{ n, from, step, to, cases, notTested }]; compare: formal-compare/v1 facts or null. → null with no arrow.
export const heatmapOf = (arrowFacts, compare) => {
  if (!arrowFacts.length) return null
  const compared = Boolean(compare)
  const olds = new Map((compare?.arrows ?? []).map((o) => [keyOf(o), o]))
  const arrows = [...arrowFacts].sort((a, b) => a.n - b.n).map((a) => {
    const old = olds.get(keyOf(a)) ?? null
    return { n: a.n, from: a.from, step: a.step, to: a.to, cases: a.cases, notTested: a.notTested, old: old && { cases: old.cases, frozen: old.frozen }, status: statusOf(a, old, compared) }
  })
  const modes = compared ? ['frozen', 'final'] : ['plain']
  const keys = compared ? COMPARED : PLAIN
  const models = new Set(arrows.map(keyOf))
  return {
    compare: compared ? { against: compare.against, at: compare.at, unmatched: compare.arrows.filter((o) => !models.has(keyOf(o))).length } : null,
    modes, arrows, ...gridOf(arrows, modes, keys), totals: totalsOf(arrows, modes, keys),
    tiles: Object.fromEntries(modes.map((m) => [m, tileOf(countsOf(arrows, m, keys), arrows.length, compared)])),
  }
}
