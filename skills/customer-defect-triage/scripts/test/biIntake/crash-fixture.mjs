import { rename } from 'node:fs/promises'
import { refreshHour } from '../../../deploy/refresh-hour.mjs'
import { bundle, harness, fields } from './fixtures.mjs'

const h = await harness([bundle('BCFR-1'), bundle('BI-1', {
  [fields.affectedCustomers.fieldId]: '', updated: '2026-10-10T04:00:00.000Z',
})], { baseline: false })
await refreshHour({ ...h.options, outputDir: process.argv[2], runId: 'run-2026-10-10T04',
  now: '2026-10-10T04:00:00.000Z', hourIO: { rename: async (from, to) => {
    if (to.endsWith('projection.json')) process.exit(23)
    return rename(from, to)
  } } })
