// Attribution of a defect to a feature of a release (SPEC-feature-delivery §5.3 methods 1 and 2, §11). Pure.
// The first method that matches wins, and every attribution carries its method:
//   1. causation: the defect's delivery-causation row names a validated introducing PR, and a Jira key in
//      that PR's title is a feature or a member of its family;
//   2. jira: the defect joined a family (delivery-defect rows: parent or link), or its parent or a linked
//      issue is a feature or a family member (delivery-customer rows). A parent outside every population
//      family (a release bucket such as BI-961) never attributes.
//   3. blame (T8, SPEC § 15; blameAttribution.mjs): the changes that last touched the lines the defect's fix PRs
//      changed carry a key of a family (or of a family defect); a customer defect not mapped says what blame found.
// R2 (attributeR2) also needs the feature delivered at or before the defect was created; a candidate feature not
// delivered yet makes the defect pending.
import { blameCandidates, blameNote } from './blameAttribution.mjs'

const day = (instant) => String(instant).slice(0, 10)
const shortRepo = (repo) => String(repo).split('/').pop()
const byKey = (a, b) => a.localeCompare(b, 'en', { numeric: true })
const LANES = new Set(['delivery-defect', 'delivery-customer'])
const CUSTOMER_LANE = 'delivery-customer'

// features: the release's delivery-feature rows (in order); causationRows: delivery-causation rows;
// blameRows: the release's delivery-blame rows; defectRows: its delivery-defect rows (a family defect's feature).
export const attributionContext = ({ release, features, causationRows = [], blameRows = [], defectRows = [] }) => {
  const members = features.flatMap((r) => [r.facts.key, ...(r.facts.familyKeys ?? [])].map((key) => [key, r.facts.key]))
  return {
    release,
    features: new Map(features.map((r) => [r.facts.key, r.facts])),
    familyOf: new Map([...members].reverse()), // the first feature of a key wins
    causations: new Map(causationRows.map((r) => [r.facts.defectKey, r.facts.introducingPr])),
    blames: new Map(blameRows.map((r) => [r.facts.defectKey, r.facts])),
    defectFeature: new Map([...defectRows].reverse().map((r) => [r.facts.key, r.facts.featureKey])), // the first row of a key wins
  }
}

// One key's rows (its delivery-defect rows and / or its delivery-customer row) → one defect.
const defectOfKey = (key, rows) => {
  const family = rows.filter((r) => r.lane === 'delivery-defect')
  const customer = rows.find((r) => r.lane === 'delivery-customer')
  const row = customer ?? family[0]
  return {
    key, created: row.facts.created ?? null, regression: row.facts.regression ?? null, row,
    parent: customer?.facts.parent ?? null, linkKeys: customer?.facts.linkKeys ?? [],
    joins: family.map((r) => ({ featureKey: r.facts.featureKey, joinedBy: r.facts.joinedBy })),
  }
}

// A defect only a delivery-causation row names (no search read it): no dates, no Jira links.
export const causationDefect = (row) => ({ key: row.facts.defectKey, created: null, regression: null, row, parent: null, linkKeys: [], joins: [] })

// rows: any ledger rows → one defect per key of the delivery-defect / delivery-customer rows, by key.
export const defectsOf = (rows) => [...Map.groupBy(rows.filter((r) => LANES.has(r.lane)), (r) => r.facts.key)]
  .sort(([a], [b]) => byKey(a, b)).map(([key, list]) => defectOfKey(key, list))

const inFamily = (feature, key) => (key === feature ? '' : `, in ${feature}'s family`)
const candidate = (featureKey, method, reason) => ({ featureKey, method, reason })

const causationCandidates = (defect, ctx) => {
  const pr = ctx.causations.get(defect.key)
  if (!pr) return []
  return pr.keys.filter((k) => ctx.familyOf.has(k)).map((k) => candidate(ctx.familyOf.get(k), 'causation',
    `introducing PR ${shortRepo(pr.repo)}#${pr.number} carries ${k}${inFamily(ctx.familyOf.get(k), k)}`))
}

const JOINED = Object.freeze({ parent: (f) => `parent in ${f}'s family`, link: (f) => `linked to ${f}'s family` })
const joinCandidates = (defect, ctx) => defect.joins.filter((j) => ctx.features.has(j.featureKey))
  .map((j) => candidate(j.featureKey, 'jira', (JOINED[j.joinedBy] ?? JOINED.link)(j.featureKey)))

const parentCandidates = ({ parent }, ctx) => {
  if (!ctx.familyOf.has(parent)) return []
  const f = ctx.familyOf.get(parent)
  return [candidate(f, 'jira', parent === f ? `parent is ${f}` : `parent ${parent}${inFamily(f, parent)}`)]
}

const linkCandidates = ({ linkKeys }, ctx) => linkKeys.filter((k) => ctx.familyOf.has(k))
  .map((k) => candidate(ctx.familyOf.get(k), 'jira', `linked to ${k}${inFamily(ctx.familyOf.get(k), k)}`))

const unique = (list) => list.filter((c, i) => list.findIndex((o) => o.featureKey === c.featureKey && o.method === c.method) === i)

// Every feature the defect could belong to, best method first.
export const candidatesOf = (defect, ctx) =>
  unique([...causationCandidates(defect, ctx), ...joinCandidates(defect, ctx), ...parentCandidates(defect, ctx), ...linkCandidates(defect, ctx), ...blameCandidates(defect, ctx)])

const withBlame = (defect, ctx, text) => (defect.row?.lane === CUSTOMER_LANE ? `${text}; ${blameNote(defect, ctx)}` : text)

const unmappedReason = (defect, ctx) => withBlame(defect, ctx, jiraReason(defect, ctx))

const jiraReason = (defect, ctx) => {
  const pr = ctx.causations.get(defect.key)
  const noLink = `no link to a feature in ${ctx.release}`
  const proof = pr ? `introducing PR ${shortRepo(pr.repo)}#${pr.number} carries no key of a feature family in ${ctx.release}; ${noLink}` : `no validated introducing PR and ${noLink}`
  if (defect.parent && !ctx.familyOf.has(defect.parent)) return `parent ${defect.parent} is outside the ${ctx.release} population (a release bucket does not count); ${proof}`
  return proof
}

const unmapped = (reason, extra = {}) => ({ featureKey: null, method: null, ...extra, reason })

// → { featureKey, method, reason } | { featureKey: null, method: null, reason }
export const attribute = (defect, ctx) => candidatesOf(defect, ctx)[0] ?? unmapped(unmappedReason(defect, ctx))

const deliveredAt = (ctx, featureKey) => ctx.features.get(featureKey)?.firstDoneOrValidated ?? null
// At or after: a defect created at the very instant of delivery is R2 (R1 takes only created < done).
const createdAfter = (defect, at) => Boolean(at) && Date.parse(defect.created) >= Date.parse(at)

// R2: the first candidate whose feature was delivered at or before the instant the defect was created.
export const attributeR2 = (defect, ctx) => {
  const candidates = candidatesOf(defect, ctx)
  if (!candidates.length) return unmapped(unmappedReason(defect, ctx))
  const hit = candidates.find((c) => createdAfter(defect, deliveredAt(ctx, c.featureKey)))
  // basis: the method's own reason, without the dates (the R2 unit lists it per defect).
  if (hit) return { ...hit, basis: hit.reason, reason: `${hit.reason} · created ${day(defect.created)}, after delivery ${day(deliveredAt(ctx, hit.featureKey))}` }
  const waiting = candidates.find((c) => !deliveredAt(ctx, c.featureKey))
  if (waiting) return unmapped(`${waiting.method === 'blame' ? 'blamed' : 'linked'} feature ${waiting.featureKey} not delivered yet`, { pending: true })
  const [first] = candidates
  return unmapped(`created ${day(defect.created)}, before ${first.featureKey} was delivered ${day(deliveredAt(ctx, first.featureKey))}: not R2 (see R1)`)
}
