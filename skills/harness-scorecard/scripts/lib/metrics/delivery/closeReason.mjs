// moss.close-reason (SPEC-feature-delivery §5, §5.2). Pure. Units are the closed (unmerged) MOSS PRs
// (delivery-pr rows) of the defects of the release's features after the dimension filters. First match:
//   1. the defect resolved anything but Done → defect-not-valid (automatic);
//   2. a person's PR for the key merged after the close → replaced (automatic, names the PR); else another
//      MOSS PR for the key (a different repo#number) that merged, before or after the close → replaced
//      ("replaced by MOSS's own <repo>#<n>", owner 2026-11-24); the person's PR is named when both exist;
//   3. the owner's answer (corrections: facts.mossCloseReason = one of the five codes, with free text);
//   4. otherwise pending: asked in Needs your input (queue/mossCloseItems.mjs), with the close comment.
// An unresolved defect with no rule-2 match is asked too. count = settled units (k = n = count),
// byCode = [{ code, label, count }] in spec order (0 included), pending = asked.
import { catalogEntry } from '../catalog.mjs'
import { answerReason, lookup, quoted, splitLeftOut } from '../unitReasons.mjs'
import { base, isCounted, releaseScope, scopeState } from './deliveryResult.mjs'
import { scopedDefects } from './defectUnits.mjs'
import { PR_LANE, prText, prsByKey } from './prUnits.mjs'

const CLOSE_REASON = 'moss.close-reason'
export const CLOSE_REASON_FIELD = 'facts.mossCloseReason'
export const CLOSE_REASONS = Object.freeze([
  { code: 'wrong-fix', label: 'wrong fix' }, { code: 'incomplete', label: 'incomplete' }, { code: 'replaced', label: 'replaced' },
  { code: 'defect-not-valid', label: 'defect not valid' }, { code: 'other', label: 'other' },
].map(Object.freeze))
export const CLOSE_LABEL = Object.freeze(Object.fromEntries(CLOSE_REASONS.map((c) => [c.code, c.label])))

const minute = (instant) => `${String(instant).slice(0, 16).replace('T', ' ')} UTC`
const shortRepo = (repo) => String(repo).split('/').pop()
const settled = (row, code, text, corrected = false) => ({ row, hit: true, corrected, detail: { code }, reason: { code, text } })

export const isClosedMoss = (f) => f?.authorClass === 'moss' && f.state === 'closed'

const byMerged = (a, b) => String(a.mergedAt).localeCompare(String(b.mergedAt))
const isMerged = (p) => p.state === 'merged'
const isSamePr = (a, b) => a.repo === b.repo && a.number === b.number
const personAfterClose = (pr) => (p) => p.authorClass === 'person' && isMerged(p) && Date.parse(p.mergedAt) > Date.parse(pr.closedAt)
const otherMossMerged = (pr) => (p) => p.authorClass === 'moss' && isMerged(p) && !isSamePr(p, pr)
const earliest = (prs, keep) => prs.filter(keep).sort(byMerged)[0]

// Rule 2: the earliest person's PR for the key merged after the MOSS PR closed, else the earliest other
// merged MOSS PR for the key (whenever it merged); undefined when neither exists.
export const replacementOf = (pr, prs) => earliest(prs, personAfterClose(pr)) ?? earliest(prs, otherMossMerged(pr))

const replacerText = (by) => (by.authorClass === 'moss' ? "MOSS's own" : by.author)

const commentText = (c) => (c ? ` · last comment ${c.author} ${String(c.createdAt ?? '').slice(0, 10)}: "${c.body}"` : '')

// prRow: a closed MOSS delivery-pr row (corrected); defect: its delivery-defect facts; prs: the key's PR facts.
export const closeReasonUnit = (prRow, defect, prs) => {
  const f = prRow.facts
  const pr = prText(f)
  if (defect?.resolution && defect.resolution !== 'Done') return settled(prRow, 'defect-not-valid', `${pr} · ${f.key} resolved ${defect.resolution}`)
  const by = replacementOf(f, prs)
  if (by) return settled(prRow, 'replaced', `${pr} ${minute(f.closedAt)} · replaced by ${replacerText(by)} ${shortRepo(by.repo)}#${by.number} merged ${minute(by.mergedAt)}`)
  const answered = lookup(CLOSE_LABEL, f.mossCloseReason)
  if (answered) return settled(prRow, f.mossCloseReason, `${pr} · you answered ${answered}${quoted(answerReason(prRow, [CLOSE_REASON_FIELD]))}`, true)
  return { row: prRow, hit: null, corrected: false, reason: { code: 'asked', text: `${pr} · asked in Needs your input${commentText(f.closeComment)}` } }
}

const byId = (a, b) => a.id.localeCompare(b.id, 'en', { numeric: true })

// The release's closed MOSS PR units over its defect rows `defectRows` (already scoped as wanted).
export const closeReasonUnits = (rows, release, defectRows) => {
  const defects = new Map(defectRows.map((r) => [r.facts.key, r.facts]))
  const prsOf = prsByKey(rows, release)
  return rows.filter((r) => r.lane === PR_LANE && r.facts?.release === release && isClosedMoss(r.facts) && defects.has(r.facts.key))
    .sort(byId).map((r) => closeReasonUnit(r, defects.get(r.facts.key), prsOf(r.facts.key)))
}

export const codeCounts = (hits) => CLOSE_REASONS.map((c) => ({ ...c, count: hits.filter((u) => u.detail?.code === c.code).length }))

const closeReasonMetric = (rows, ctx) => {
  const scope = releaseScope(rows, ctx)
  const units = splitLeftOut(closeReasonUnits(rows, scope.release, scopedDefects(rows, scope.release, scope.rows)))
  const state = scopeState(scope, ctx.sources, units.units.length)
  const hits = units.units.filter((u) => u.hit === true)
  const counted = isCounted(state)
  return {
    ...base(catalogEntry(CLOSE_REASON), units, ctx), ...state,
    count: counted ? hits.length : null, k: hits.length, n: hits.length, pending: units.units.length - hits.length, value: null,
    byCode: counted ? codeCounts(hits) : null, release: scope.release,
  }
}

export const CLOSE_REASON_METRICS = Object.freeze({ [CLOSE_REASON]: closeReasonMetric })
