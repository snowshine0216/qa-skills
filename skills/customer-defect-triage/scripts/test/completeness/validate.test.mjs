import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { stageExpectations } from '../../../../../lib/run-trace/completeness.mjs'
import { PHASE_ORDER } from '../../lib/operations/phase-manifest.mjs'
import { completenessPipeline, validateCompleteness } from '../../lib/completeness/index.mjs'
import { caseInput, loadFixture, withOpenLaterAttempt } from './fixtures.mjs'

const typesOf = (result) => (result.missingEvidence ?? []).map((row) => row.type)
const DOMAIN = join(dirname(fileURLToPath(import.meta.url)), '../../lib/completeness')

describe('validateCompleteness', () => {
  it('returns green only when every completeness rule holds', async () => {
    const fixture = await loadFixture()
    const result = validateCompleteness(caseInput(fixture, 'complete-green'))
    expect(result.status).toBe('green')
    expect(result.candidatePublishable).toBe(true)
    expect(result.evaluated).toBe(true)
    expect(result.missingEvidence).toEqual([])
  })

  it('treats an in-progress run as not_yet_evaluated rather than failed', async () => {
    const fixture = await loadFixture()
    const result = validateCompleteness(caseInput(fixture, 'in-progress-unevaluated'))
    expect(result.status).toBe('not_yet_evaluated')
    expect(result.evaluated).toBe(false)
    expect(result.candidatePublishable).toBe(false)
    expect(result.missingEvidence).toEqual([])
  })

  it.each([
    ['missing-lifecycle', 'missing_lifecycle'],
    ['missing-trace', 'missing_trace'],
    ['missing-decision', 'missing_decision'],
    ['missing-receipt', 'missing_receipt'],
    ['missing-artifact', 'missing_artifact'],
    ['missing-high-water-mark', 'missing_high_water_mark'],
    ['missing-dispatch', 'missing_dispatch'],
    ['missing-pre-publication-report', 'missing_pre_publication_report'],
    ['residual-redaction', 'residual_redaction'],
  ])('detects %s', async (name, type) => {
    const fixture = await loadFixture()
    const result = validateCompleteness(caseInput(fixture, name))
    expect(result.status).toBe('incomplete')
    expect(result.candidatePublishable).toBe(false)
    expect(result.health).toBe('degraded')
    expect(typesOf(result)).toContain(type)
  })

  it('treats not_proposal_eligible as a complete terminal decision', async () => {
    const fixture = await loadFixture()
    const complete = caseInput(fixture, 'complete-green')
    const [fingerprint] = complete.fingerprints
    const result = validateCompleteness({
      ...complete,
      decisions: [{ issueFingerprint: fingerprint, disposition: 'not_proposal_eligible' }],
    })
    expect(typesOf(result)).not.toContain('missing_decision')
    expect(result.status).toBe('green')
  })

  it('treats a later open cost attempt as a lifecycle gap', async () => {
    const fixture = await loadFixture()
    const result = validateCompleteness(withOpenLaterAttempt(caseInput(fixture, 'complete-green')))
    expect(result.status).toBe('incomplete')
    expect(result.candidatePublishable).toBe(false)
    expect(typesOf(result)).toContain('missing_lifecycle')
  })

  it.each(['phaseManifest', 'costEvents', 'candidateProjection'])(
    'does not go green when %s is missing',
    async (field) => {
      const fixture = await loadFixture()
      const { [field]: _omitted, ...input } = caseInput(fixture, 'complete-green')
      const result = validateCompleteness(input)
      expect(result.status).toBe('incomplete')
      expect(result.candidatePublishable).toBe(false)
    },
  )

  it('keeps an in-progress run unevaluated when oracle inputs are absent', () => {
    const result = validateCompleteness({
      runStatus: 'in_progress',
      prePublicationReport: { schemaVersion: 'x' },
    })
    expect(result.status).toBe('not_yet_evaluated')
    expect(result.evaluated).toBe(false)
    expect(result.candidatePublishable).toBe(false)
  })

  it('does not let later delivery receipts repair an incomplete candidate', async () => {
    const fixture = await loadFixture()
    const result = validateCompleteness(caseInput(fixture, 'post-publication-delivery-cannot-repair'))
    expect(result.status).toBe('incomplete')
    expect(result.candidatePublishable).toBe(false)
    expect(typesOf(result)).toContain('missing_lifecycle')
  })

  it('takes expectations from PHASE_ORDER and cost events, never from trace', async () => {
    const fixture = await loadFixture()
    const pipeline = completenessPipeline()
    expect(pipeline.map((row) => row.stage)).toEqual([...PHASE_ORDER])
    const costEvents = fixture.complete.costEvents
    const bare = stageExpectations({ pipeline, costEvents })
    const withTrace = stageExpectations({
      pipeline, costEvents, traceRecords: fixture.complete.traceRecords,
    })
    expect(withTrace).toEqual(bare)
    expect(bare.map((row) => row.stage)).toEqual([...PHASE_ORDER])
  })

  it('does not import trace.jsonl as an expectation oracle', async () => {
    const names = await readFile(join(DOMAIN, 'index.mjs'), 'utf8').catch(() => '')
    const files = ['validate.mjs', 'checks.mjs', 'pipeline.mjs', 'from-state.mjs', 'index.mjs']
    const texts = await Promise.all(files.map(async (name) => {
      try { return await readFile(join(DOMAIN, name), 'utf8') } catch { return names }
    }))
    expect(texts.join('\n')).not.toMatch(/trace\.jsonl/)
  })
})
