// Judge groups (SPEC-judgment "Clusters", coarsened by the coordinator 2026-11-18). Pure.
// Pending cases are grouped by a judge-group key, NOT by case.cluster (the per-signature
// cluster stays on the case for the known registry and carry-forward):
//   <job>#<build>:<sorted signal ids | none>:<sha8 of the first failure message's shape>
// Cases are ordered by TC id; a group past 12 cases or 12 images is split into `…:p1`, `…:p2`.
import { sha8, slug } from '../../../../../lib/qa-review/index.mjs'
import { JUDGE_REQUEST_LIMITS } from './limits.mjs'
import { shapeOf } from './shape.mjs'

export { shapeOf }
export const CLUSTER_LIMITS = JUDGE_REQUEST_LIMITS

export const IMAGE_KINDS = Object.freeze(['spectre-baseline', 'spectre-test', 'spectre-diff'])

/** Spectre baseline / test / diff images of a case. */
export const imageCount = (kase) => (kase.evidence ?? []).filter((e) => IMAGE_KINDS.includes(e.kind)).length

const byString = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
const byTcId = (a, b) => byString(a.tcId, b.tcId) || byString(a.caseId, b.caseId)

const signalKey = (kase) => [...new Set((kase.signals ?? []).map((s) => s.id))].sort(byString).join(',') || 'none'

/** `<job>#<build>:<sorted signal ids>:<sha8(shape of attempts[0].message)>` */
export const judgeGroupKey = (kase) =>
  `${kase.job}#${kase.build?.number}:${signalKey(kase)}:${sha8(shapeOf(kase.attempts?.[0]?.message ?? ''))}`

const groupByKey = (cases) => cases.reduce((acc, kase) => {
  const key = judgeGroupKey(kase)
  return { ...acc, [key]: [...(acc[key] ?? []), kase] }
}, {})

// Greedy in TC order: a case joins the current part unless it would pass a limit.
// A part never starts empty, so one case over the image limit still gets its own part.
const chunk = (cases, limits) => cases.reduce((parts, kase) => {
  const last = parts.at(-1)
  const images = imageCount(kase)
  const fits = last && last.cases.length < limits.cases && last.images + images <= limits.images
  if (!fits) return [...parts, { cases: [kase], images }]
  return [...parts.slice(0, -1), { cases: [...last.cases, kase], images: last.images + images }]
}, [])

const named = (base, parts) => parts.map((p, i) => {
  const split = parts.length > 1
  const id = split ? `${base}:p${i + 1}` : base
  return Object.freeze({ id, base, slug: slug(id), part: split ? i + 1 : null, cases: p.cases, images: p.images })
})

/** @returns {{ id, base, slug, part: number|null, cases, images }[]} */
export const clusterCases = (cases, limits = CLUSTER_LIMITS) => {
  const groups = groupByKey(cases)
  return Object.keys(groups).sort(byString)
    .flatMap((base) => named(base, chunk([...groups[base]].sort(byTcId), limits)))
}
