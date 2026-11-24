// moss.wasted (SPEC-feature-delivery §5). Pure. Units are the MOSS PRs (delivery-pr rows with authorClass
// moss) of the defects of the release's features after the dimension filters, any PR state. A hit when the
// defect resolved anything but Done (Will Not Fix, Duplicate, Cannot Reproduce, …), a miss when Done,
// pending while unresolved. count = k, value = k / n with the Wilson interval; lower is better.
import { catalogEntry } from '../catalog.mjs'
import { splitLeftOut } from '../unitReasons.mjs'
import { base, isCounted, releaseScope, scopeState } from './deliveryResult.mjs'
import { scopedDefects } from './defectUnits.mjs'
import { PR_LANE, wastedUnit } from './prUnits.mjs'

const WASTED = 'moss.wasted'

const byKey = (a, b) => a.id.localeCompare(b.id, 'en', { numeric: true })

const wastedMetric = (rows, ctx) => {
  const scope = releaseScope(rows, ctx)
  const defects = new Map(scopedDefects(rows, scope.release, scope.rows).map((r) => [r.facts.key, r.facts]))
  const mossPrs = rows.filter((r) => r.lane === PR_LANE && r.facts?.release === scope.release && r.facts.authorClass === 'moss' && defects.has(r.facts.key))
  const result = base(catalogEntry(WASTED), splitLeftOut([...mossPrs].sort(byKey).map((r) => wastedUnit(r, defects.get(r.facts.key)))), ctx)
  const state = scopeState(scope, ctx.sources, result.n ?? 0)
  const numbers = isCounted(state) ? { count: result.k } : { value: null, ci: null, count: null }
  return { ...result, ...state, ...numbers, release: scope.release }
}

export const MOSS_METRICS = Object.freeze({ [WASTED]: wastedMetric })
