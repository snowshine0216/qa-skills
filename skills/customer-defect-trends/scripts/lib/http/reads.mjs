import { indexByKey } from '../customer/index.mjs'
import { bucketWithCustomers } from '../customer/membership.mjs'
import { applyDrafts } from '../projection/withDrafts.mjs'
import { issueDetail } from './issueDetail.mjs'

const readIndex = async (readCustomerIndex) => {
  if (typeof readCustomerIndex !== 'function') return null
  return readCustomerIndex()
}

const readPreview = async (readIssuePreview) => {
  if (typeof readIssuePreview !== 'function') return null
  return readIssuePreview()
}

export function createReadHandlers({
  readProjection,
  listRecords,
  readRecord,
  readCustomerIndex,
  readIssuePreview,
  jiraBrowseBase,
  listDrafts = async () => [],
} = {}) {
  if (typeof readProjection !== 'function') {
    throw new Error('Read handlers require a projection reader')
  }
  const draftsOf = typeof listDrafts === 'function' ? listDrafts : async () => []
  const withDrafts = async (records) => applyDrafts(records ?? [], await draftsOf())
  return Object.freeze({
    manager: async () => {
      const projection = await readProjection()
      if (projection == null) return { error: 'projection_missing' }
      return projection
    },
    bucket: async (click) => bucketWithCustomers({
      records: await withDrafts(await listRecords()),
      click,
      index: await readIndex(readCustomerIndex),
      preview: await readPreview(readIssuePreview),
      jiraBrowseBase,
    }),
    issue: async (key) => {
      const record = await readRecord(key)
      const [merged] = await withDrafts(record == null ? [] : [record])
      const entry = indexByKey(await readIndex(readCustomerIndex)).get(key)
      return issueDetail(merged ?? record, entry, { jiraBrowseBase })
    },
  })
}
