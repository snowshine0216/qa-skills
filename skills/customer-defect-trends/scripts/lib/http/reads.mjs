import { decisionFromSidecar, decorateRecord } from '../classification/readerState.mjs'
import { indexByKey } from '../customer/index.mjs'
import { bucketWithCustomers } from '../customer/membership.mjs'
import { applyDrafts } from '../projection/withDrafts.mjs'
import { issueDetail } from './issueDetail.mjs'
import { sanitizeManagerProjection } from '../analytics/compatibility.mjs'
import { currentFrom, withPin } from './pin.mjs'

const readIndex = async (readCustomerIndex) => {
  if (typeof readCustomerIndex !== 'function') return null
  return readCustomerIndex()
}

const readPreview = async (readIssuePreview) => {
  if (typeof readIssuePreview !== 'function') return null
  return readIssuePreview()
}

const decorateLoaded = async (records, { drafts, readAssessment }) => {
  const decorated = await Promise.all((records ?? []).map(async (record) => {
    if (record == null) return record
    const assessment = readAssessment ? await readAssessment(record.key) : null
    if (!assessment && !record.decision) return record
    return decorateRecord({
      record,
      assessment,
      decision: decisionFromSidecar(record, assessment),
      draft: drafts.find((draft) => draft.key === record.key) ?? null,
    })
  }))
  return applyDrafts(decorated, drafts)
}

export function createReadHandlers(options = {}) {
  const {
    readProjection,
    listRecords,
    readRecord,
    readCustomerIndex,
    readIssuePreview,
    jiraBrowseBase,
    listDrafts = async () => [],
    readAssessment,
  } = options
  if (typeof readProjection !== 'function') {
    throw new Error('Read handlers require a projection reader')
  }
  const draftsOf = typeof listDrafts === 'function' ? listDrafts : async () => []
  const withDrafts = async (records) => decorateLoaded(records, {
    drafts: await draftsOf(),
    readAssessment,
  })
  const pin = (payload, current) => withPin(payload, current)
  return Object.freeze({
    manager: async (release, bundleVersion, context) => {
      const current = await currentFrom(options)
      const projection = await readProjection(release, current, context, bundleVersion)
      if (projection == null) return { error: 'projection_missing' }
      if (projection.error) return projection
      return pin(sanitizeManagerProjection(projection), current)
    },
    bucket: async (click) => pin(await bucketWithCustomers({
      records: await withDrafts(await listRecords()),
      click,
      index: await readIndex(readCustomerIndex),
      preview: await readPreview(readIssuePreview),
      jiraBrowseBase,
    }), await currentFrom(options)),
    issue: async (key) => {
      const record = await readRecord(key)
      const [merged] = await withDrafts(record == null ? [] : [record])
      const entry = indexByKey(await readIndex(readCustomerIndex)).get(key)
      return pin(issueDetail(merged ?? record, entry, { jiraBrowseBase }), await currentFrom(options))
    },
  })
}
