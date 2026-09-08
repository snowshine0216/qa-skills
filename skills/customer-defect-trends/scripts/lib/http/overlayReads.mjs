import {
  assessmentSummary,
  decisionFromSidecar,
  decorateRecord,
} from '../classification/readerState.mjs'
import { previewByKey } from '../customer/preview.mjs'
import { evidenceSummary, redactBlindProposal } from '../evidence/summary.mjs'
import { buildQueue } from '../overlay/queue.mjs'
import { hasBlindJudgment, listReviewEvents } from '../review/events.mjs'
import { sanitizeDraftSource } from '../sanitize/draftSource.mjs'
import { currentFrom, withPin } from './pin.mjs'

const QUEUE = '/api/overlay/queue'
const ITEM = /^\/api\/overlay\/item\/([^/]+)$/

const copyList = (value) => [...(value ?? [])]

const emptySource = () => ({
  summary: '',
  description: '',
  comments: [],
  affectedCustomersPlaintext: '',
})

const previewFields = (entry) => ({
  summary: typeof entry?.summary === 'string' ? entry.summary : '',
  status: typeof entry?.status === 'string' ? entry.status : '',
  customers: Array.isArray(entry?.customers) ? [...entry.customers] : [],
})

const overlayStatus = (raw, entry) => {
  const live = typeof raw?.status === 'string' ? raw.status : ''
  return live || previewFields(entry).status
}

const loadPreview = async (readIssuePreview) => {
  if (typeof readIssuePreview !== 'function') return null
  return readIssuePreview()
}

export function toQueueItem(record, preview) {
  return {
    key: record.key,
    escalated: record.escalated,
    regression: record.regression,
    unlabeled: {
      deliverySurface: record.deliverySurface.length === 0,
      capability: record.capability.length === 0,
      rcaClass: record.rcaClass === null,
    },
    ...previewFields(preview),
  }
}

export function toQueuePayload(records, preview) {
  const list = records ?? []
  const byKey = new Map(list.map((record) => [record.key, record]))
  const lookup = previewByKey(preview)
  const queue = buildQueue(list)
  const itemsOf = (keys) => keys.map((key) => toQueueItem(byKey.get(key), lookup.get(key)))
  return { attention: itemsOf(queue.attention), rest: itemsOf(queue.rest) }
}

export function toOverlayItem({
  record, draft, source, status, customers, assessment, decision, evidence, blind,
}) {
  const decorated = decorateRecord({
    record,
    assessment: assessment ?? record.assessment ?? null,
    decision: decision ?? record.decision ?? null,
    draft: draft ?? record.draft ?? null,
  })
  return redactBlindProposal({
    key: decorated.key,
    escalated: decorated.escalated,
    regression: decorated.regression,
    deliverySurface: copyList(decorated.deliverySurface),
    capability: copyList(decorated.capability),
    rcaClass: decorated.rcaClass,
    rcaGist: decorated.rcaGist ?? null,
    overlay: { ...record.overlay },
    draft: decorated.draft,
    decision: decorated.decision,
    assessment: assessmentSummary(decorated.assessment),
    evidence: evidenceSummary(evidence, assessment ?? decorated.assessment),
    blind: blind === true,
    source,
    status: typeof status === 'string' ? status : '',
    customers: Array.isArray(customers) ? [...customers] : [],
  })
}

const parseUrl = (request) => new URL(request.url ?? '/', 'http://localhost')

const eventsOf = async (outputRoot) => (outputRoot ? listReviewEvents(outputRoot) : [])

export function createOverlayReadHandlers(options = {}) {
  const {
    listRecords,
    readRecord,
    readDraft,
    readDraftInput,
    readIssuePreview,
    readAssessment,
    readEvidence,
    readOverlayFlags,
    outputRoot,
  } = options
  const pin = async (payload) => withPin(payload, await currentFrom(options))
  return Object.freeze({
    queue: async () => pin(toQueuePayload(await listRecords(), await loadPreview(readIssuePreview))),
    item: async (key) => {
      const record = await readRecord(key)
      if (!record) return { error: 'not_found' }
      const draft = readDraft ? await readDraft(key) : null
      const assessment = readAssessment ? await readAssessment(key) : null
      const evidence = readEvidence ? await readEvidence(key) : null
      const flags = readOverlayFlags ? await readOverlayFlags(key) : {}
      const judged = hasBlindJudgment(await eventsOf(outputRoot), key)
      const raw = readDraftInput ? await readDraftInput(key) : emptySource()
      const entry = previewByKey(await loadPreview(readIssuePreview)).get(key)
      return pin(toOverlayItem({
        record,
        draft,
        source: sanitizeDraftSource(raw),
        status: overlayStatus(raw, entry),
        customers: previewFields(entry).customers,
        assessment,
        decision: decisionFromSidecar(record, assessment),
        evidence,
        blind: flags.blind === true && !judged,
      }))
    },
  })
}

export async function dispatchOverlayRead(handlers, request) {
  if (request.method !== 'GET') return null
  const url = parseUrl(request)
  if (url.pathname === QUEUE) return handlers.queue()
  const item = url.pathname.match(ITEM)
  if (item) return handlers.item(decodeURIComponent(item[1]))
  return null
}
