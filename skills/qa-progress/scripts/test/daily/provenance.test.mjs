import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { request, space } from './fixtures/space.mjs'
test('report and manifest link exact saved collection bytes, source states and report/batch identity', async () => {
  const s = space()
  try {
    const result = await s.cli(request())
    const report = JSON.parse(readFileSync(result.paths.reportPath))
    const bytes = readFileSync(join(result.paths.runDir, 'source/collection.json'))
    const digest = createHash('sha256').update(bytes).digest('hex')
    expect(report.provenance).toContainEqual({ id: 'source/collection.json', revisionId: digest, hash: digest })
    const manifest = JSON.parse(readFileSync(result.paths.manifestPath))
    expect(manifest).toMatchObject({ reportId: 'qa-progress-daily:daily-fixture', batchId: null, sources: report.sources })
  } finally { s.cleanup() }
})
