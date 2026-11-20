// Plans that will never be approved (SPEC-no-silent-pending §4.3). Pure. Their draft cases would
// otherwise stay "plan not approved yet" forever. An unapproved plan is closed when:
// - its folder is not a feature folder (`blind-BCIN-9416-20261020`): an experiment;
// - its status is `superseded` (named by "Superseded by:"), or `abandoned` (`cancelled`, …);
// - it is the bare-key folder (`BCIN-1140`) and a feature-folder plan of the same key is approved
//   and dated on or after it (a split into platform folders, or a replacement). Platform siblings
//   (`BCIN-1140-ios` next to an approved `BCIN-1140-web`) never close each other.
// An approved plan is never closed: it counts in every plan rate.
import { featureFolderKey } from '../../../../../lib/qa-plans/featureFolder.mjs'
import { byLane } from './joins.mjs'

const NOT_SCORED = 'so the plan is not scored'
export const CLOSURE_REASONS = Object.freeze({
  'plan-experiment': (p) => `${p.facts.folder} is not a feature folder (an experiment), ${NOT_SCORED}`,
  'plan-superseded': (p, by) => `plan status ${p.facts.statusRaw ?? 'unknown'}, superseded by ${by}, ${NOT_SCORED}`,
  'plan-abandoned': (p) => `plan status ${p.facts.statusRaw ?? 'abandoned'}: stopped before approval, ${NOT_SCORED}`,
})

// Only plans with a folder: scenario rows find their plan by folder.
const plansOf = (rows) => byLane(rows, 'plan-scenario').filter((r) => r.facts.kind === 'plan' && typeof r.facts.folder === 'string')

const isFeature = (p) => Boolean(featureFolderKey(p.facts.folder))
const isBareKey = (p) => Boolean(p.facts.key) && p.facts.folder === p.facts.key

const replacement = (p, plans) => plans.find((o) =>
  o !== p && isFeature(o) && o.facts.key === p.facts.key && o.facts.status === 'approved' && o.date >= p.date)

const inferredSupersede = (p, plans) => {
  const other = isBareKey(p) ? replacement(p, plans) : null
  return other ? { code: 'plan-superseded', by: `${other.facts.folder} (approved)` } : null
}

// → { code, by } | null for one plan row, given every plan row. Explicit statuses win over inference.
const closureOf = (p, plans) => {
  if (p.facts.status === 'approved') return null
  if (!isFeature(p)) return { code: 'plan-experiment' }
  if (p.facts.statusRaw === 'superseded') return { code: 'plan-superseded', by: p.facts.supersededBy ?? 'a later plan' }
  if (p.facts.status === 'abandoned') return { code: 'plan-abandoned' }
  return inferredSupersede(p, plans)
}

// rows → Map folder → { code, by, plan } for every closed plan.
export const closedPlans = (rows) => {
  const plans = plansOf(rows)
  return new Map(plans.flatMap((p) => {
    const closure = closureOf(p, plans)
    return closure ? [[p.facts.folder, { ...closure, plan: p }]] : []
  }))
}

export const closureReason = ({ code, by, plan }) => ({ code, text: CLOSURE_REASONS[code](plan, by) })
