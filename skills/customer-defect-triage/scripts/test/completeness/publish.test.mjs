import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { publishCompleteGeneration, validateCompleteness } from '../../lib/completeness/index.mjs'
import { caseInput, loadFixture, withOpenLaterAttempt } from './fixtures.mjs'

const tempDir = (label) => mkdtemp(join(tmpdir(), `cdt-complete-${label}-`))

const publish = (input, extra = {}) => publishCompleteGeneration({
  ...input,
  completeness: extra.completeness ?? validateCompleteness(input),
  lastKnownGood: extra.lastKnownGood,
  ...extra,
})

describe('publishCompleteGeneration', () => {
  it('publishes, notifies, replaces last-known-good, and enters headlines only when green', async () => {
    const fixture = await loadFixture()
    const input = caseInput(fixture, 'complete-green')
    const result = await publish(input, { lastKnownGood: fixture.lastKnownGood })
    expect(result.published).toBe(true)
    expect(result.publishedProjection).toEqual(input.candidateProjection)
    expect(result.replacedLastKnownGood).toBe(true)
    expect(result.lastKnownGood).toEqual(input.candidateProjection)
    expect(result.notified).toBe(true)
    expect(result.releasedOutboxItems).toEqual(input.outbox.items)
    expect(result.headlineIncluded).toBe(true)
    expect(result.health).toBe('ok')
  })

  it.each([
    'missing-lifecycle',
    'missing-trace',
    'missing-decision',
    'missing-receipt',
    'missing-artifact',
    'missing-high-water-mark',
    'missing-dispatch',
    'missing-pre-publication-report',
    'in-progress-unevaluated',
    'residual-redaction',
    'post-publication-delivery-cannot-repair',
  ])('blocks publish, notify, last-known-good, and headlines for %s', async (name) => {
    const fixture = await loadFixture()
    const result = await publish(caseInput(fixture, name), { lastKnownGood: fixture.lastKnownGood })
    expect(result.published).toBe(false)
    expect(result.publishedProjection).toBeUndefined()
    expect(result.replacedLastKnownGood).toBe(false)
    expect(result.lastKnownGood).toEqual(fixture.lastKnownGood)
    expect(result.notified).toBe(false)
    expect(result.releasedOutboxItems).toEqual([])
    expect(result.headlineIncluded).toBe(false)
  })

  it('does not publish when a later cost attempt is still open', async () => {
    const fixture = await loadFixture()
    const result = await publish(
      withOpenLaterAttempt(caseInput(fixture, 'complete-green')),
      { lastKnownGood: fixture.lastKnownGood },
    )
    expect(result.published).toBe(false)
    expect(result.publishedProjection).toBeUndefined()
    expect(result.replacedLastKnownGood).toBe(false)
    expect(result.lastKnownGood).toEqual(fixture.lastKnownGood)
    expect(result.notified).toBe(false)
    expect(result.releasedOutboxItems).toEqual([])
    expect(result.headlineIncluded).toBe(false)
  })

  it('preserves last-known-good when oracle and candidate are absent', async () => {
    const fixture = await loadFixture()
    const result = await publishCompleteGeneration({
      prePublicationReport: { schemaVersion: 'x' },
      lastKnownGood: fixture.lastKnownGood,
    })
    expect(result.published).toBe(false)
    expect(result.publishedProjection).toBeUndefined()
    expect(result.replacedLastKnownGood).toBe(false)
    expect(result.lastKnownGood).toEqual(fixture.lastKnownGood)
    expect(result.notified).toBe(false)
    expect(result.headlineIncluded).toBe(false)
  })

  it('does not replace last-known-good when the candidate projection is missing', async () => {
    const fixture = await loadFixture()
    const { candidateProjection: _omitted, ...input } = caseInput(fixture, 'complete-green')
    const result = await publish(input, { lastKnownGood: fixture.lastKnownGood })
    expect(result.published).toBe(false)
    expect(result.replacedLastKnownGood).toBe(false)
    expect(result.lastKnownGood).toEqual(fixture.lastKnownGood)
    expect(result.notified).toBe(false)
    expect(result.headlineIncluded).toBe(false)
  })

  it('writes an immutable pre-publication report before the publish decision', async () => {
    const fixture = await loadFixture()
    const outputDir = await tempDir('report')
    const reportPath = join(outputDir, 'pre-publication-report.json')
    const seen = []
    const result = await publishCompleteGeneration({
      ...caseInput(fixture, 'complete-green'),
      lastKnownGood: fixture.lastKnownGood,
      reportPath,
      writeJson: async (path, value) => {
        seen.push({ path, published: false, value })
        return value
      },
    })
    expect(seen).toHaveLength(1)
    expect(seen[0].path).toBe(reportPath)
    expect(seen[0].value.schemaVersion).toBe('customer-defect-triage/pre-publication-report/v1')
    expect(result.prePublicationReport).toEqual(seen[0].value)
    expect(Object.isFrozen(result.prePublicationReport)).toBe(true)
  })

  it('quarantines residual findings with category and JSON path only', async () => {
    const fixture = await loadFixture()
    const result = await publish(caseInput(fixture, 'residual-redaction'), {
      lastKnownGood: fixture.lastKnownGood,
    })
    expect(result.health).toBe('degraded')
    expect(result.quarantine).toEqual([{ category: 'token', path: '$.headers.authorization' }])
    expect(JSON.stringify(result.quarantine)).not.toContain('leaked-secret-token')
    expect(JSON.stringify(result.quarantine)).not.toContain('Bearer')
  })

  it('persists the report to a temp dir without publishing an incomplete candidate', async () => {
    const fixture = await loadFixture()
    const outputDir = await tempDir('blocked')
    const reportPath = join(outputDir, 'pre-publication-report.json')
    const { writeJson } = await import('../../lib/stage4/persist.mjs')
    const result = await publishCompleteGeneration({
      ...caseInput(fixture, 'missing-lifecycle'),
      lastKnownGood: fixture.lastKnownGood,
      reportPath,
      writeJson: async (path, value) => {
        await writeJson(path, value)
        return value
      },
    })
    const written = JSON.parse(await readFile(reportPath, 'utf8'))
    expect(written.schemaVersion).toBe('customer-defect-triage/pre-publication-report/v1')
    expect(result.published).toBe(false)
    expect(result.lastKnownGood).toEqual(fixture.lastKnownGood)
  })
})
