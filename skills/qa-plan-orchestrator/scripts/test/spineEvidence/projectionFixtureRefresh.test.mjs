import { expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { changeFixture, componentChangeFixture, deepFreeze, refreshChangeFixtureBytes } from './fixtures/projectionFixture.mjs'
import { buildProjectedChangeSourceContext, buildProjectedChangeCoverage } from '../../lib/changeImpact/projectedChangeCoverage.mjs'

const digest = value => createHash('sha256').update(value).digest('hex')

it('refreshes deeply frozen authority inputs without changing any caller-owned field', () => {
  const input = structuredClone(changeFixture().verifiedInputs)
  input.decisions.probe = { status: 'unknown' }
  const before = structuredClone(input)
  deepFreeze(input)
  const refreshed = refreshChangeFixtureBytes(input)
  expect(input).toEqual(before)
  expect(refreshed).not.toBe(input)
  expect(refreshed.receipt).not.toBe(input.receipt)
  expect(refreshed.row).toBe(refreshed.bindings.execution_projection.rows[0])
  expect(refreshed.receipt.decisions_sha256).not.toBe(input.receipt.decisions_sha256)
  expect(JSON.parse(refreshed.dependencyBytes.decision_snapshot).decisions).toEqual(refreshed.decisions)
  expect(refreshed.bindings.execution_projection.decisions_sha256).toBe(digest(refreshed.dependencyBytes.decision_snapshot))
  expect(JSON.parse(refreshed.receiptBytes)).toEqual(refreshed.receipt)
  expect(buildProjectedChangeSourceContext({ verifiedInputs: refreshed }).failures).toEqual([])
})

it('refreshes a frozen whole component graph with aligned outer authority and preserved inner aliases', () => {
  const input = componentChangeFixture()
  input.decisions.probe = { status: 'unknown' }
  const before = structuredClone(input)
  deepFreeze(input)
  const refreshed = refreshChangeFixtureBytes(input)
  expect(input).toEqual(before)
  expect(refreshed).not.toBe(input)
  expect(refreshed.receiptBytes).toBe(refreshed.verifiedInputs.receiptBytes)
  for (const key of ['spine', 'row', 'obligationLedger', 'bindings', 'receipt', 'decisions', 'mapping', 'sourceManifest', 'sourceBytesById', 'dependencyBytes']) {
    expect(refreshed[key]).toBe(refreshed.verifiedInputs[key])
    expect(refreshed[key]).not.toBe(input[key])
  }
  expect(refreshed.row).toBe(refreshed.bindings.execution_projection.rows[0])
  expect(refreshed.check).toBe(refreshed.row.planned_technical_checks[0])
  expect(refreshed.sourceContext.verifiedInputs).toBe(refreshed.verifiedInputs)
  const coverage = buildProjectedChangeCoverage({ ...refreshed, spineEvidence: refreshed.verifiedInputs })
  expect(coverage.failures).toEqual([])
  expect(coverage.strictProof.status).toBe('pass')
})

it.each([['changeFixture', changeFixture], ['componentChangeFixture', componentChangeFixture]])('keeps %s construction current across source bytes, proof and derived coverage', (_name, build) => {
  const input = build()
  const refreshed = refreshChangeFixtureBytes(deepFreeze(input))
  for (const role of ['source_manifest', 'spine', 'obligations', 'bindings', 'raw_decisions', 'decision_snapshot']) {
    const key = `${role === 'decision_snapshot' ? 'decisions' : role}_sha256`
    expect(refreshed.receipt[key]).toBe(digest(refreshed.dependencyBytes[role]))
  }
  expect(JSON.parse(refreshed.receiptBytes)).toEqual(refreshed.receipt)
  expect(refreshed.planText).toBe(refreshed.verifiedInputs.planText)
  expect(refreshed.sourceContext.failures).toEqual([])
  const coverage = buildProjectedChangeCoverage({ ...refreshed, spineEvidence: refreshed.verifiedInputs })
  expect(coverage.ok).toBe(true)
  expect(coverage.strictProof.status).toBe('pass')
  expect(coverage.atomAudits[0].row_ids).toEqual([refreshed.rowId])
})

it.each(['changed-ui-contract', 'forged-source'])('preserves failure of a cloned %s instead of validating stale outer aliases', kind => {
  const original = componentChangeFixture()
  const input = structuredClone(original)
  if (kind === 'changed-ui-contract') input.row.contract.witnesses[0].action_fragments = ['Open the saved report.']
  else input.sourceBytesById['github:PR-1'] += '\n+forged()\n'
  const before = structuredClone(input)
  const refreshed = refreshChangeFixtureBytes(deepFreeze(input))
  expect(input).toEqual(before)
  expect(refreshed.row).toBe(refreshed.verifiedInputs.row)
  expect(refreshed.sourceBytesById).toBe(refreshed.verifiedInputs.sourceBytesById)
  const coverage = buildProjectedChangeCoverage({ ...refreshed, spineEvidence: refreshed.verifiedInputs })
  expect(coverage.ok).toBe(false)
  expect(coverage.failures.length).toBeGreaterThan(0)
  expect(buildProjectedChangeCoverage({ ...original, spineEvidence: original.verifiedInputs }).ok).toBe(true)
})
