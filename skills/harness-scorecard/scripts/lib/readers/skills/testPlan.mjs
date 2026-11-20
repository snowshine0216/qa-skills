// qa-test-plan folder → `plan-scenario` rows (SPEC-skill-run-reader). Pure: the I/O edge hands in
// the files it read. One plan row per folder; scenario rows only where a frozen AI draft exists.
import { featureFolderKey } from '../../../../../../lib/qa-plans/featureFolder.mjs'
import { isIsoDate } from '../../ledger/schema.mjs'
import { rowId } from '../../../../../../lib/scorecard-ledger/rowId.mjs'
import { matchCases } from './planMatch.mjs'

const STATUS = {
  approved: 'approved',
  skeleton: 'active', 'skeleton-approved': 'active', detailed: 'active', draft: 'active', 'in-review': 'active',
  abandoned: 'abandoned', superseded: 'abandoned', cancelled: 'abandoned', canceled: 'abandoned', withdrawn: 'abandoned',
}

const firstToken = (value) => String(value ?? '').replace(/\*/g, '').trim().split(/[\s(]/)[0].toLowerCase() || null
// "Superseded by: <folder>" in the plan header (SPEC-no-silent-pending §4.2), first token only.
// Header only (before the first "## "), fields split on newlines and " · " as parsePlan does.
const headerFields = (text) => String(text ?? '').split(/^## /m)[0].split(/\n| · /).map((s) => s.trim())
export const supersededByOf = (text) => {
  const value = headerFields(text).map((f) => /^\**Superseded by:?\**\s*(.+)$/i.exec(f)?.[1]).find(Boolean) ?? ''
  return value.replace(/[*`[\]]/g, '').trim().split(/[\s(]/)[0].replace(/[^\w.-]/g, '') || null
}
const headerStatus = (text) => (text ? firstToken(/^\**Status:?\**\s*(.+)$/m.exec(text)?.[1]) : null)

export const planStatus = ({ planText = null, currentRevision = null, skeletonApproval = null }) => {
  const statusRaw = firstToken(currentRevision?.plan_status) ?? headerStatus(planText) ?? (skeletonApproval ? 'skeleton-approved' : null)
  return { status: statusRaw ? STATUS[statusRaw] ?? null : null, statusRaw }
}

const compact = (digits) => (digits ? `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}` : null)
const isoIn = (text) => [...String(text ?? '').matchAll(/\b(20\d{2}-\d{2}-\d{2})\b/g)].map((m) => m[1])
const approvalLineDates = (text) => String(text ?? '').split('\n').filter((line) => /approv/i.test(line)).flatMap(isoIn)

// "First draft or approval date": the earliest dated evidence of the plan's own progress.
export const planDate = ({ folder, planText = null, currentRevision = null, skeletonApproval = null, draftDir = null, fallbackDate }) => {
  const candidates = [
    compact(/(\d{8})/.exec(draftDir ?? '')?.[1]),
    compact(/-(\d{8})$/.exec(folder)?.[1]),
    compact(/^(\d{8})/.exec(currentRevision?.revision ?? '')?.[1]),
    isoIn(skeletonApproval?.recordedAt)[0],
    ...approvalLineDates(planText),
  ].filter(isIsoDate).sort()
  return candidates[0] ?? fallbackDate
}

export const planKeyOf = (folder) => featureFolderKey(folder) ?? /([A-Z][A-Z0-9_]*-\d+)/.exec(folder)?.[1] ?? null
const projectOf = (key) => (key ? key.split('-')[0] : null)

const baseRow = (id, date, key, facts, source) => ({ id, lane: 'plan-scenario', date, project: projectOf(key), view: null, job: null, model: null, facts, source })

const scenario = (input, ctx, c, { inDraft, inApproved, matchedBy, matchUnclear }) =>
  baseRow(rowId('plan-scenario', input.folder, 'scenario', c.id), ctx.date, ctx.key,
    { kind: 'scenario', key: ctx.key, folder: input.folder, caseId: c.id, title: c.title, inDraft, inApproved, planApproved: ctx.planApproved, matchedBy, matchUnclear },
    { kind: 'qa-test-plan', ref: input.draft.ref, hash: input.draft.hash ?? null, readAt: ctx.readAt })

// SPEC-nft-authentic decision 1: TC ids are never reused, so a frozen draft's TC cases match by id
// only — draft-only is deleted, approved-only is added, and neither is a match question. Legacy
// drafts and T-numbered cases keep the title fallback, and their leftovers stay unclear.
const idOnlyOf = (draft) => (c) => draft.frozen === true && c.id.startsWith('TC-')

const scenarioRows = (input, ctx) => {
  if (!input.approvedCases) return input.draft.cases.map((c) => scenario(input, ctx, c, { inDraft: true, inApproved: null, matchedBy: null, matchUnclear: false }))
  const idOnly = idOnlyOf(input.draft)
  const { pairs, draftOnly, approvedOnly } = matchCases(input.draft.cases, input.approvedCases, { idOnly })
  const addedUnclear = input.draft.frozen !== true || draftOnly.some((c) => !idOnly(c))
  return [
    ...pairs.map((p) => scenario(input, ctx, { ...p.draft, title: p.draft.title || p.approved.title }, { inDraft: true, inApproved: true, matchedBy: p.by, matchUnclear: false })),
    ...draftOnly.map((c) => scenario(input, ctx, c, { inDraft: true, inApproved: false, matchedBy: null, matchUnclear: !idOnly(c) })),
    ...approvedOnly.map((c) => scenario(input, ctx, c, { inDraft: false, inApproved: true, matchedBy: null, matchUnclear: addedUnclear })),
  ].sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }))
}

// draft.frozen.json `provenance.kind` (e.g. 'rebuilt-from-transcript'); anything but a short slug → null.
export const freezeProvenanceOf = (kind) => (typeof kind === 'string' && /^[a-z-]{1,40}$/.test(kind) ? kind : null)

const caseCountOf = (input) => (input.approvedCases?.length ? input.approvedCases.length : input.currentRevision?.case_count ?? null)

export const buildPlanRows = (input, readAt) => {
  const planText = input.plan?.text ?? null
  const { status, statusRaw } = planStatus({ planText, currentRevision: input.currentRevision, skeletonApproval: input.skeletonApproval })
  const folderRef = `qa-test-plan/${input.folder}`
  if (!statusRaw) return { rows: [], quarantine: [{ ref: folderRef, reason: 'NO_PLAN_STATUS', detail: null }], noFrozenDraft: !input.draft }
  const key = planKeyOf(input.folder)
  const date = planDate({ ...input, planText, draftDir: input.draft?.dir ?? null })
  const plan = baseRow(rowId('plan-scenario', input.folder, 'plan'), date, key,
    { kind: 'plan', key, folder: input.folder, status, statusRaw, supersededBy: supersededByOf(planText), caseCount: caseCountOf(input), hasFrozenDraft: Boolean(input.draft), freezeProvenance: freezeProvenanceOf(input.freezeProvenance) },
    { kind: 'qa-test-plan', ref: input.plan?.ref ?? folderRef, hash: input.plan?.hash ?? null, readAt })
  const ctx = { date, key, readAt, planApproved: status === 'approved' }
  return { rows: [plan, ...(input.draft ? scenarioRows(input, ctx) : [])], quarantine: [], noFrozenDraft: !input.draft }
}
