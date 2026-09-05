import { buildQueue } from '../overlay/queue.mjs'
import { sanitizeDraftSource } from '../sanitize/draftSource.mjs'

const QUEUE = '/api/overlay/queue'
const ITEM = /^\/api\/overlay\/item\/([^/]+)$/

const copyList = (value) => [...(value ?? [])]

const emptySource = () => ({
  summary: '',
  description: '',
  comments: [],
  affectedCustomersPlaintext: '',
})

export function toQueueItem(record) {
  return {
    key: record.key,
    escalated: record.escalated,
    regression: record.regression,
    unlabeled: {
      deliverySurface: record.deliverySurface.length === 0,
      capability: record.capability.length === 0,
      rcaClass: record.rcaClass === null,
    },
  }
}

export function toQueuePayload(records) {
  const list = records ?? []
  const byKey = new Map(list.map((record) => [record.key, record]))
  const queue = buildQueue(list)
  const itemsOf = (keys) => keys.map((key) => toQueueItem(byKey.get(key)))
  return { attention: itemsOf(queue.attention), rest: itemsOf(queue.rest) }
}

export function toOverlayItem({ record, draft, source }) {
  return {
    key: record.key,
    escalated: record.escalated,
    regression: record.regression,
    deliverySurface: copyList(record.deliverySurface),
    capability: copyList(record.capability),
    rcaClass: record.rcaClass,
    rcaGist: record.rcaGist ?? null,
    overlay: { ...record.overlay },
    draft: draft ?? null,
    source,
  }
}

const parseUrl = (request) => new URL(request.url ?? '/', 'http://localhost')

export function createOverlayReadHandlers({
  listRecords,
  readRecord,
  readDraft,
  readDraftInput,
} = {}) {
  return Object.freeze({
    queue: async () => toQueuePayload(await listRecords()),
    item: async (key) => {
      const record = await readRecord(key)
      if (!record) return { error: 'not_found' }
      const draft = readDraft ? await readDraft(key) : null
      const raw = readDraftInput ? await readDraftInput(key) : emptySource()
      return toOverlayItem({ record, draft, source: sanitizeDraftSource(raw) })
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
