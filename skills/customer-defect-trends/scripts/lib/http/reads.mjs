import { indexByKey } from '../customer/index.mjs'
import { bucketWithCustomers } from '../customer/membership.mjs'
import { issueDetail } from './issueDetail.mjs'

const readIndex = async (readCustomerIndex) => {
  if (typeof readCustomerIndex !== 'function') return null
  return readCustomerIndex()
}

export function createReadHandlers({
  readProjection,
  listRecords,
  readRecord,
  readCustomerIndex,
  jiraBrowseBase,
} = {}) {
  if (typeof readProjection !== 'function') {
    throw new Error('Read handlers require a projection reader')
  }
  return Object.freeze({
    manager: async () => {
      const projection = await readProjection()
      if (projection == null) return { error: 'projection_missing' }
      return projection
    },
    bucket: async (click) => bucketWithCustomers({
      records: await listRecords(),
      click,
      index: await readIndex(readCustomerIndex),
    }),
    issue: async (key) => {
      const record = await readRecord(key)
      const entry = indexByKey(await readIndex(readCustomerIndex)).get(key)
      return issueDetail(record, entry, { jiraBrowseBase })
    },
  })
}
