import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import {
  decorateRecordsFromSidecars,
  loadAssessment,
} from '../../lib/classification/loadSidecars.mjs'
import { trendsRecord } from '../projection/fixtures/record.mjs'

const dirs = []
const tempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-trends-sidecars-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('loadSidecars', () => {
  it('returns records unchanged when the assessments directory is missing', async () => {
    const records = [trendsRecord({ key: 'BCFR-T001' })]
    expect(await decorateRecordsFromSidecars(records, tempRoot())).toBe(records)
    expect(await loadAssessment(tempRoot(), 'BCFR-T001')).toBeNull()
  })

  it('decorates a record from assessments/<KEY>.json without mutating the original', async () => {
    const snapshotRoot = tempRoot()
    const record = Object.freeze(trendsRecord({
      key: 'BCFR-T001',
      rcaClass: 'spec-gap',
      rcaGist: 'Prompt locale decimal behavior is unspecified.',
      overlay: Object.freeze({
        deliverySurfaceAcceptedAt: null,
        capabilityAcceptedAt: null,
        rcaAcceptedAt: '2026-08-01T00:00:00.000Z',
      }),
    }))
    await writeJsonAtomic(join(snapshotRoot, 'assessments', 'BCFR-T001.json'), {
      key: 'BCFR-T001',
      snapshotId: 'snap-1',
      outcome: 'classified',
      sourceBundleDigest: 'c'.repeat(64),
      proposed: {
        deliverySurface: { values: ['Library-Prompt'] },
        capability: { values: ['export'] },
        rca: { value: 'missed-test', testingGapSubtype: 'missed-test' },
      },
    })
    const [decorated] = await decorateRecordsFromSidecars([record], snapshotRoot)
    expect(decorated).not.toBe(record)
    expect(decorated.rcaClass).toBe('spec-gap')
    expect(decorated.decision.rca.state).toBe('conflicted')
    expect(decorated.decision.rca.conflict.candidate).toBe('missed-test')
    expect(decorated.assessment.outcome).toBe('classified')
    expect(record.rcaClass).toBe('spec-gap')
  })

  it('does not certify a human value when persisted v2 context is missing', async () => {
    const snapshotRoot = tempRoot()
    const record = trendsRecord({
      key: 'BCFR-T001',
      rcaClass: 'missed-test',
      rcaGist: 'Coverage missed the export filter.',
      overlay: { rcaAcceptedAt: '2026-08-01T00:00:00.000Z' },
    })
    await writeJsonAtomic(join(snapshotRoot, 'assessments', 'BCFR-T001.json'), {
      key: 'BCFR-T001',
      schemaVersion: 'customer-defect-trends-assessment/v2',
      snapshotId: 'snap-1',
      outcome: 'classified',
      sourceBundleDigest: 'c'.repeat(64),
      proposed: { rca: { value: 'missed-test' } },
    })

    const [decorated] = await decorateRecordsFromSidecars([record], snapshotRoot)
    expect(decorated.decision.rca.state).toBe('conflicted')
    expect(decorated.decision.rca.currentlyVerified).toBe(false)
    expect(decorated.assessment.schemaVersion).toBe('customer-defect-trends-assessment/v1')
    expect(decorated.assessment).not.toHaveProperty('decisionContext')
  })
})
