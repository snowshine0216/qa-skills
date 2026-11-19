// Evidence bundle for one escape-population defect or one run finding (SPEC-data-accuracy §4.7); a
// plan case goes to planEvidence.mjs (§4.9), a plan row to planRowEvidence.mjs (SPEC-unit-details §2.7).
// Pure: ledger rows + a folder listing (evidenceListing.mjs) → header, plan, runs (each with its
// session). Every path is relative to the output folder, ready for GET /api/evidence-file. A title
// match is a hint and says "not confirmed"; a missing folder gives an empty section, never an error.
// The transcript is a location string to copy: it is never a served path.
import { featureFolderKey } from '../../../../../lib/qa-plans/featureFolder.mjs'
import { countedEscape, effectiveEscapeState } from '../metrics/escape.mjs'
import { restepLive } from '../queue/restepItems.mjs'
import { list, receiptView, shotOf } from './evidenceParts.mjs'
import { planScenarioBundle } from './planEvidence.mjs'
import { planRowBundle } from './planRowEvidence.mjs'
import { closestByTitle } from './titleOverlap.mjs'

const CLOSEST = 'closest by title, not confirmed'
const EXCLUDED = 'the run saw something similar and excluded it, not confirmed'
const CURRENT = 'current plan, not frozen'
const SHOT_CAP = 6
const DEFECT_PREFIX = 'defect:'

const isFinding = (row) => row.lane === 'run-finding' && row.facts?.kind === 'finding'
const isRun = (row) => row.lane === 'run-finding' && row.facts?.kind === 'run'
const isScenario = (row) => row.lane === 'plan-scenario' && row.facts?.kind === 'scenario'
const isPlan = (row) => row.lane === 'plan-scenario' && row.facts?.kind === 'plan'
const keyOf = (row) => row.id.slice(DEFECT_PREFIX.length)

// Whether the server builds an evidence bundle for this row; the units panel shows the Evidence
// button only then (SPEC-unit-details §1 N1).
// An automation-review call (origin areview) opens areviewEvidence.mjs; a Grok pipeline row has none.
const OWN_LANES = new Set(['defect', 'verify', 'author-pr'])
export const isAreview = (row) => row.lane === 'pipeline-tc' && row.facts?.origin === 'areview'
export const hasEvidence = (row) => OWN_LANES.has(row.lane) || isFinding(row) || isScenario(row) || isPlan(row) || isAreview(row)

// → { ok: true, row } | { ok: false, status, code }
export const evidenceTarget = (rows, id) => {
  if (typeof id !== 'string' || id === '') return { ok: false, status: 400, code: 'MISSING_ID' }
  const row = rows.find((r) => r.id === id)
  if (!row) return { ok: false, status: 404, code: 'UNKNOWN_ROW' }
  return hasEvidence(row) ? { ok: true, row } : { ok: false, status: 400, code: 'NOT_EVIDENCE_TARGET' }
}

const featureKeyOf = (target) => {
  if (target.lane === 'defect') return target.facts?.escapeFeature ?? target.facts?.featureKeys?.[0] ?? null
  if (target.lane === 'plan-scenario') return target.facts?.key ?? featureFolderKey(target.facts?.folder) ?? null
  return target.facts?.planKey ?? featureFolderKey(target.facts?.feature) ?? null
}

// The feature, the plan folder of a plan row or plan case (else null: the feature key's folder), the
// run folders the ledger knows for it (the listing adds folders on disk) and, for a plan case, its
// case id (the listing then reads that case's text).
export const bundleScope = (target, rows) => {
  const featureKey = featureKeyOf(target)
  const folders = rows.filter((r) => r.lane === 'run-finding' && featureKey && r.facts?.planKey === featureKey).map((r) => r.facts.feature)
  const runFolders = [...new Set([...folders, ...(isFinding(target) ? [target.facts.feature] : [])])].filter(Boolean).sort()
  const planFolder = target.lane === 'plan-scenario' ? target.facts?.folder ?? null : null
  return { featureKey, planFolder, runFolders, caseId: isScenario(target) ? target.facts.caseId ?? null : null }
}

const answersOf = (row) => list(row?.corrections).map((c) => ({ field: String(c.field).replace(/^facts\./, ''), to: c.to, reason: c.reason ?? null, at: c.at ?? null }))

const defectState = (d) => ({
  status: d?.facts?.status ?? null, resolution: d?.facts?.resolution ?? null, escapeState: d ? effectiveEscapeState(d) ?? null : null,
  missedAt: d?.facts?.missedAt ?? null, counted: d ? countedEscape(d) : null,
})

// restep: whether the queue has a live re-step card for the defect (the panel's callout reads it).
const header = (target, defect, featureKey, rows) => (target.lane === 'defect'
  ? {
    key: keyOf(target), findingId: null, title: target.facts?.summary ?? null, feature: featureKey, run: null, ...defectState(target),
    answers: answersOf(target), restep: restepLive(target, rows),
  }
  : {
    key: target.facts.jiraKey ?? null, findingId: target.facts.findingId ?? null, title: target.facts.title ?? defect?.facts?.summary ?? null,
    feature: featureKey, run: target.facts.run ?? null, folder: target.facts.feature ?? null, issueKind: target.facts.issueKind ?? null,
    jiraKeySource: target.facts.jiraKeySource ?? null, ...defectState(defect), answers: [...answersOf(target), ...answersOf(defect)],
  })

// --- runs ----------------------------------------------------------------------------------
const issueIdOf = (f) => f.issueId ?? (/^I-\d+$/.test(f.findingId ?? '') ? f.findingId : null)
const fileOf = (items, field, value) => (value ? list(items).find((i) => i[field] === value)?.file ?? null : null)

const linkedView = (entry) => (row) => {
  const f = row.facts
  const issueId = issueIdOf(f)
  return {
    rowId: row.id, findingId: f.findingId ?? null, issueId, title: f.title ?? null, jiraKeySource: f.jiraKeySource ?? null,
    file: f.sourceRef ?? fileOf(entry.issues, 'id', issueId), audit: f.auditRef ?? fileOf(entry.issueAudits, 'id', issueId),
    cases: list(f.cases).map((tc) => ({ tc, audit: fileOf(entry.caseAudits, 'tc', tc) })),
  }
}

// One screenshot per id in turn, so the cap is shared rather than filled by the first case.
const shotsFor = (entry, ids) => {
  const perId = [...new Set(ids)].map((id) => list(entry.evidence).filter(shotOf(id)))
  const rounds = Math.max(0, ...perId.map((l) => l.length))
  return [...new Set(Array.from({ length: rounds }, (_, i) => perId.map((l) => l[i])).flat().filter(Boolean))].slice(0, SHOT_CAP)
}

// A case audit is matched by its plan title when the plan has the case: many audit headings carry
// only a status (`# TC-128 — blocked`).
const closestCasesOf = (entry, title, planCases) => closestByTitle(title, list(entry.caseAudits)
  .map((c) => ({ ...c, title: planCases.find((p) => p.tc === c.tc)?.title ?? c.title })))
  .map((c) => ({ tc: c.tc, title: c.title, audit: c.file, score: c.score, label: CLOSEST }))

const excludedOf = (entry, title) => closestByTitle(title, list(entry.excluded), { limit: Infinity })
  .map((x) => ({ id: x.id, title: x.title, file: x.file, score: x.score, label: EXCLUDED }))

const readRun = (entry, title, links, planCases) => {
  const linked = links.map(linkedView(entry))
  const linkedCases = linked.flatMap((l) => l.cases.map((c) => c.tc))
  const closestCases = linkedCases.length ? [] : closestCasesOf(entry, title, planCases)
  const ids = [...linked.map((l) => l.issueId).filter(Boolean), ...linkedCases, ...closestCases.map((c) => c.tc)]
  return { results: `${entry.ref}/test-results.md`, linked, closestCases, excluded: excludedOf(entry, title), shots: shotsFor(entry, ids) }
}

const UNREAD = Object.freeze({ results: null, linked: [], closestCases: [], excluded: [], shots: [] })
const sameRun = (entry) => (row) => row.facts.feature === entry.folder && row.facts.run === entry.run

const runView = (rows, title, linkRows, planCases) => (entry) => {
  const runRow = rows.find((r) => isRun(r) && sameRun(entry)(r))
  const body = entry.hasResults ? readRun(entry, title, linkRows.filter(sameRun(entry)), planCases) : UNREAD
  return {
    folder: entry.folder, run: entry.run, ref: entry.ref, date: runRow?.date ?? null, state: runRow?.facts?.runState ?? null,
    unread: !entry.hasResults, ...body,
    session: { receipts: list(entry.receipts).map(receiptView(rows, runRow?.model)), laneBrief: entry.laneBrief ?? null },
  }
}

const byRun = (a, b) => a.run.localeCompare(b.run) || a.folder.localeCompare(b.folder)
const runOrder = (target) => (a, b) => {
  if (!isFinding(target)) return byRun(a, b)
  const own = (e) => (sameRun(e)(target) ? 0 : 1)
  return own(a) - own(b) || byRun(a, b)
}

// --- plan ----------------------------------------------------------------------------------
const planView = (plan, title, runs, rows) => {
  const p = plan ?? {}
  const covering = [...new Set(runs.flatMap((r) => r.linked.flatMap((l) => l.cases.map((c) => c.tc))))]
  const cases = covering.map((tc) => ({ tc, title: list(p.cases).find((c) => c.tc === tc)?.title ?? null, source: 'linked issue' }))
  const closest = covering.length ? [] : closestByTitle(title, list(p.cases)).map((c) => ({ ...c, label: CLOSEST }))
  const current = !p.frozen && list(p.caseFiles).length ? { label: CURRENT, files: p.caseFiles } : null
  return {
    state: p.frozen ? 'frozen' : current ? 'current' : 'none', folder: p.folder ?? null, frozen: p.frozen ?? null, current,
    cases, closest, receipts: list(p.receipts).map(receiptView(rows, null)),
  }
}

const linkRowsOf = (target, key, rows) => rows.filter((r) => isFinding(r) && (r.id === target.id || (key && r.facts.jiraKey === key)))

export const evidenceBundle = (target, rows, listing) => {
  if (isScenario(target)) return planScenarioBundle(target, rows, listing)
  if (isPlan(target)) return planRowBundle(target, rows, listing)
  const { featureKey } = bundleScope(target, rows)
  const defect = target.lane === 'defect' ? target : rows.find((r) => r.lane === 'defect' && target.facts.jiraKey && keyOf(r) === target.facts.jiraKey)
  const head = header(target, defect, featureKey, rows)
  const runs = [...list(listing?.runs)].sort(runOrder(target)).map(runView(rows, head.title, linkRowsOf(target, head.key, rows), list(listing?.plan?.cases)))
  return { id: target.id, kind: target.lane === 'defect' ? 'defect' : 'finding', header: head, plan: planView(listing?.plan, head.title, runs, rows), runs }
}
