// Mirrored leaf test for scripts/lib/spine/coverageLedgerMapping.mjs.
// countLedgerRows/loadCoverageSpine/resolveSpineMappingTable/
// buildSpineValidationChecks already have solid existing coverage (via the
// runPhase.mjs facade in scripts/test/runPhase.resolveSpineMappingTable.test.mjs
// and scripts/test/runPhase.malformedSpine.test.mjs, plus indirectly through
// this batch's own postValidatePhase4c/5a/6 fixtures). This file covers the
// two exports with zero coverage anywhere: loadCoverageSpineOrThrow (the
// strict phase-3 variant that throws on a malformed-but-present spine,
// unlike the permissive loadCoverageSpine) and loadCoverageLedgerDocument.
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadCoverageSpineOrThrow, loadCoverageLedgerDocument } from '../../lib/spine/coverageLedgerMapping.mjs'

describe('loadCoverageSpineOrThrow', () => {
  let dir
  afterEach(() => {
    if (dir) { rmSync(dir, { recursive: true, force: true }); dir = undefined }
  })

  it('returns {} when coverage_spine.json does not exist (pre-Milestone-④ runs)', async () => {
    dir = mkdtempSync(join(tmpdir(), 'spine-or-throw-'))
    await expect(loadCoverageSpineOrThrow(dir, 'BCIN-1')).resolves.toEqual({})
  })

  it('returns the parsed spine when the file is valid JSON', async () => {
    dir = mkdtempSync(join(tmpdir(), 'spine-or-throw-'))
    const spine = { platform_matrix: { Library: ['Report'] }, dimensions: [] }
    writeFileSync(join(dir, 'coverage_spine.json'), JSON.stringify(spine))
    await expect(loadCoverageSpineOrThrow(dir, 'BCIN-1')).resolves.toEqual(spine)
  })

  it('throws PHASE_3_MALFORMED_SPINE — never silently degrades to {} — when the file is present but not valid JSON', async () => {
    dir = mkdtempSync(join(tmpdir(), 'spine-or-throw-'))
    writeFileSync(join(dir, 'coverage_spine.json'), 'not valid json {{{')
    await expect(loadCoverageSpineOrThrow(dir, 'BCIN-1')).rejects.toThrow(/PHASE_3_MALFORMED_SPINE/)
  })
})

describe('loadCoverageLedgerDocument', () => {
  let dir
  afterEach(() => {
    if (dir) { rmSync(dir, { recursive: true, force: true }); dir = undefined }
  })

  it('returns null when context/coverage_ledger_<featureId>.json does not exist', async () => {
    dir = mkdtempSync(join(tmpdir(), 'ledger-doc-'))
    mkdirSync(join(dir, 'context'), { recursive: true })
    await expect(loadCoverageLedgerDocument('BCIN-1', dir)).resolves.toBeNull()
  })

  it('returns the parsed ledger document when present', async () => {
    dir = mkdtempSync(join(tmpdir(), 'ledger-doc-'))
    mkdirSync(join(dir, 'context'), { recursive: true })
    const ledger = { candidates: [{ knowledge_pack_row_id: 'BCIN-7:x', title: 'x' }] }
    writeFileSync(join(dir, 'context', 'coverage_ledger_BCIN-1.json'), JSON.stringify(ledger))
    await expect(loadCoverageLedgerDocument('BCIN-1', dir)).resolves.toEqual(ledger)
  })
})


import { resolveSpineMappingTable, buildSpineValidationChecks } from '../../lib/spine/coverageLedgerMapping.mjs'
import { compileSpineExecutionProjection } from '../../lib/spineEvidence/spineExecutionProjection.mjs'
import { validatePlanSpineCoverage } from '../../lib/spineEvidence/planSpineCoverage.mjs'
import { executionScenariosFromPlan } from '../../lib/execution/executionPlanProjection.mjs'
import { projectionFixture } from '../spineEvidence/fixtures/projectionFixture.mjs'

it('uses explicit projected title arrays without title/Iterates augmentation', () => {
  const x = projectionFixture(); const projection = compileSpineExecutionProjection(x)
  const scenarios = executionScenariosFromPlan(x.planText)
  const mapping = { [x.rowId]: ['Copy remains private'] }
  expect(resolveSpineMappingTable({}, {}, scenarios, x.spine, { mode: 'projected', explicitMapping: mapping, projection })).toEqual(mapping)
  expect(() => resolveSpineMappingTable({}, {}, scenarios, x.spine, { mode: 'projected', projection })).toThrow(/mapping/)
  const strictProof = validatePlanSpineCoverage({ ...x, mapping })
  expect(buildSpineValidationChecks(x.spine, scenarios, mapping, {}, { projection, strictProof }).every(check => check.result.ok)).toBe(true)
})
it('missing authority/source proof cannot silently produce zero projected checks', () => {
  const projection = { mode: 'projected', ok: false, failures: ['invalid projection'] }
  expect(buildSpineValidationChecks({}, [], {}, {}, { projection }).some(check => check.result.ok === false)).toBe(true)
})
