import { createTrendsServer } from '../../lib/http/server.mjs'
import { projectRecords } from '../../lib/projection/project.mjs'
import {
  majorityLabeledRecords, syntheticCustomerIndex, unlabeledRecords,
} from './fixtures/manager.mjs'

const listen = (server) => new Promise((resolve, reject) => {
  server.once('error', reject)
  server.listen(0, '127.0.0.1', resolve)
})

export const startFixtureServer = async () => {
  const unlabeled = unlabeledRecords()
  const majority = majorityLabeledRecords()
  // INC999 is planted only as this comment. Display names stay Acme Fixture Co
  // and Beta Fixture; the standing page must never leak the token.
  const index = syntheticCustomerIndex(majority)
  const emptyRegistries = { deliverySurface: [], capability: [] }
  const projections = {
    '0-labeled': projectRecords(unlabeled, emptyRegistries, index),
    'majority-labeled': projectRecords(majority, emptyRegistries, index),
  }
  const records = {
    '0-labeled': unlabeled,
    'majority-labeled': majority,
  }
  let fixture = 'majority-labeled'
  const currentRecords = () => records[fixture]
  const byKey = () => new Map(currentRecords().map((record) => [record.key, record]))
  let keys = byKey()
  const server = createTrendsServer({
    readProjection: async () => projections[fixture],
    listRecords: async () => currentRecords(),
    readRecord: async (key) => keys.get(key) ?? null,
    readCustomerIndex: async () => index,
  })
  await listen(server)
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    use(name) {
      fixture = name
      keys = byKey()
    },
    close: () => new Promise((resolveClose) => server.close(resolveClose)),
  }
}
