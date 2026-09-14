import { describe, expect, it, onTestFinished } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { digestOf } from '../../lib/delivery/digest.mjs'
import { readOriginSources } from '../../lib/http/originSources.mjs'
import { writeRecord } from '../../lib/record/persist.mjs'
import { writeCurrent } from '../../lib/refresh/pointer.mjs'
import { snapshotDir } from '../../lib/refresh/store.mjs'
import { trendsRecord } from '../projection/fixtures/record.mjs'

const SNAPSHOT = 'snap-origin-scope-contract'
const KEY = 'BCIN-1'

async function seed(originScope) {
  const outputRoot = mkdtempSync(join(tmpdir(), 'cdt-origin-scope-'))
  onTestFinished(() => rmSync(outputRoot, { recursive: true, force: true }))
  await writeCurrent(outputRoot, { snapshotId: SNAPSHOT, reviewRevision: 4 })
  const published = snapshotDir(outputRoot, SNAPSHOT)
  await writeRecord(published, trendsRecord({
    key: KEY, project: 'BCIN', reportBuild: 'MicroStrategy ONE December 2025',
  }))
  const activeKeys = [KEY]
  await writeJsonAtomic(join(published, 'population.json'), {
    schemaVersion: 'customer-defect-trends-population/v1', snapshotId: SNAPSHOT, activeKeys,
  })
  await writeJsonAtomic(join(published, 'refresh-manifest.json'), {
    schemaVersion: 'customer-defect-trends-refresh-manifest/v1', snapshotId: SNAPSHOT,
    reviewRevision: 4, digest: 'manifest-contract', refreshStatus: 'published',
    assessmentIntegrated: true, assessmentStatus: 'complete', fullRefreshComplete: true,
  })
  await writeJsonAtomic(join(published, 'receipts', 'search.json'), {
    schemaVersion: 'customer-defect-trends-source-receipt/v1', complete: true, itemCount: 1,
  })
  if (originScope) await writeJsonAtomic(join(published, 'receipts', 'origin-scope.json'), originScope)
  return { outputRoot, populationDigest: digestOf(activeKeys) }
}

describe('origin scope receipt validation', () => {
  it.each([
    ['wrong schema', (digest) => ({ schemaVersion: 'wrong', snapshotId: SNAPSHOT, complete: true, reportBuilds: ['25.10'], populationDigest: digest })],
    ['wrong snapshot', (digest) => ({ schemaVersion: 'customer-defect-trends-origin-scope/v1', snapshotId: 'foreign', complete: true, reportBuilds: ['25.10'], populationDigest: digest })],
    ['wrong population digest', () => ({ schemaVersion: 'customer-defect-trends-origin-scope/v1', snapshotId: SNAPSHOT, complete: true, reportBuilds: ['25.10'], populationDigest: 'wrong' })],
  ])('rejects a present receipt with %s', async (_label, receipt) => {
    const seeded = await seed(receipt(digestOf([KEY])))
    await expect(readOriginSources({ outputRoot: seeded.outputRoot })).resolves.toEqual({
      error: 'origin_source_unavailable', reason: 'origin-scope-invalid',
    })
  })

  it('allows a missing optional receipt', async () => {
    const seeded = await seed()
    await expect(readOriginSources({ outputRoot: seeded.outputRoot })).resolves.toMatchObject({
      snapshotId: SNAPSHOT, originScope: null,
    })
  })
})
