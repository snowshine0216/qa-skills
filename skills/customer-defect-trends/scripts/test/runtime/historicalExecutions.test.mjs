import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildCoverageCells } from '../../lib/evidence/coverageCells.mjs'
import { sha256Hex } from '../../lib/evidence/identity.mjs'
import { lookupHistoricalEvidence } from '../../lib/evidence/lookup.mjs'
import { createHistoricalAcquisitionBudget } from '../../lib/runtime/historicalAcquisitionBudget.mjs'
import {
  listHistoricalExecutions,
  resolveExecutionRunsRoot,
} from '../../lib/runtime/historicalExecutions.mjs'
import { cellInput } from '../evidence/fixtures/coverageCells.mjs'
import { FEATURE, SKILL, featureRunsRoot, writeV3Run } from '../evidence/fixtures/executionSources.mjs'

const CUTOFF = '2026-01-15T00:00:00.000Z'
const NOW = () => '2026-09-01T00:00:00.000Z'
const HEX = /^[a-f0-9]{64}$/
const NO_TESTING = /no-testing|not-tested|not tested/i

function tempDir() {
  return mkdtempSync(join(tmpdir(), 'cdt-hist-exec-'))
}

function opaqueRootId(sourceRoot) {
  try {
    return sha256Hex(realpathSync(sourceRoot))
  } catch {
    return sha256Hex(sourceRoot)
  }
}

function opaqueRunId(sourceRoot, runFolderId) {
  return sha256Hex(`${opaqueRootId(sourceRoot)}${runFolderId}`)
}

function limitsOf({ executionRoots, maxRuns = 30, maxFiles = 120 }) {
  return {
    requestCeiling: 120, elapsedMs: 900000, concurrency: 1, retryCeiling: 1,
    requestReservation: 12, providerCeilings: { 'execution-source': 48 },
    localLimits: { maxRuns, maxFiles, maxTotalBytes: 134217728, maxFileBytes: 8388608 },
    historical: {
      runtimeMode: 'fixture',
      confluence: { allowedOrigin: 'http://127.0.0.1' },
      roots: { executionRoots },
    },
  }
}

function budgetFor(limits) {
  return createHistoricalAcquisitionBudget({ limits })
}

async function listAt(parent, { maxRuns, maxFiles, roots, complaint, readFile } = {}) {
  const executionRoots = roots ?? [join(parent, SKILL)]
  const budget = limitsOf({ executionRoots, maxRuns, maxFiles })
  return listHistoricalExecutions({
    budget,
    requestBudget: budgetFor(budget),
    featureKey: FEATURE,
    complaint,
    readFile,
  })
}

async function lookupOf(history) {
  return lookupHistoricalEvidence({
    complaint: { key: 'BCIN-6936', featureKey: FEATURE },
    cutoffAt: CUTOFF,
    deps: {
      listExecutions: async () => history,
      now: NOW,
      config: { portal: { allowedOrigins: [] } },
    },
  })
}

function persistLookup(dir, lookup) {
  const lookupPath = join(dir, 'lookup.json')
  const cells = buildCoverageCells(cellInput({
    attempts: [],
    executionSearch: lookup.executionSearch,
  }))
  const evidencePath = join(dir, 'test-evidence.json')
  writeFileSync(lookupPath, `${JSON.stringify(lookup)}\n`)
  writeFileSync(evidencePath, `${JSON.stringify({
    cells: cells.cells,
    executionSearch: lookup.executionSearch,
    discoveredAttempts: lookup.discoveredAttempts,
  })}\n`)
  return {
    lookup: JSON.parse(readFileSync(lookupPath, 'utf8')),
    testEvidence: JSON.parse(readFileSync(evidencePath, 'utf8')),
  }
}

function expectTruncated(search, reason) {
  expect(search.status).toBe('truncated')
  expect(search.complete).toBe(false)
  expect(search.inventoryComplete).toBe(false)
  expect(search.truncated).toBe(true)
  expect(search.reason).toBe(reason)
}

function expectUnknownNotCertified(lookup, persisted) {
  expect(lookup.executed?.status).toBe('unknown')
  expect(persisted.lookup.executed?.status).toBe('unknown')
  expect(persisted.lookup.executionSearch.inventoryComplete).toBe(false)
  expect(persisted.testEvidence.cells.every((cell) => cell.executed !== 'gap')).toBe(true)
  expect(JSON.stringify(persisted)).not.toMatch(NO_TESTING)
  expect(JSON.stringify(lookup)).not.toMatch(NO_TESTING)
}

describe('historical executions', () => {
  it('resolves skill-directory and parent-of-skill executionRoots to the same runs path', () => {
    const parent = '/tmp/output'
    const skill = 'qa-browser-test'
    const featureKey = 'BCIN-9122'
    expect(resolveExecutionRunsRoot({ sourceRoot: parent, skill, featureKey }))
      .toBe('/tmp/output/qa-browser-test/BCIN-9122/runs')
    expect(resolveExecutionRunsRoot({ sourceRoot: joinSkill(parent, skill), skill, featureKey }))
      .toBe('/tmp/output/qa-browser-test/BCIN-9122/runs')
  })

  it('historical execution discovery retains truncation reason and loaded history at every budget boundary', async () => {
    const persistRoot = tempDir()
    const skillRoot = (parent) => join(parent, SKILL)

    const deniedListingParent = tempDir()
    writeV3Run(deniedListingParent)
    const deniedListing = await listAt(deniedListingParent, { maxFiles: 0 })
    expectTruncated(deniedListing.executionSearch, 'file-ceiling')
    expect(deniedListing.journal?.events ?? []).toEqual([])
    expect(JSON.stringify(deniedListing.executionSearch)).not.toContain(deniedListingParent)
    expect(deniedListing.executionSearch.scope.sourceRootIds.every((id) => HEX.test(id))).toBe(true)
    expect(deniedListing.executionSearch.requestCount).toBe(0)

    const oneFileParent = tempDir()
    writeV3Run(oneFileParent)
    const oneFile = await listAt(oneFileParent, { maxFiles: 2 })
    expectTruncated(oneFile.executionSearch, 'file-ceiling')
    expect(oneFile.run?.run_id ?? oneFile.run?.runId).toBeTruthy()
    expect(oneFile.executionSearch.itemCount).toBeGreaterThanOrEqual(1)
    expect(oneFile.executionSearch.contentDigests.length).toBeGreaterThanOrEqual(1)
    expect(oneFile.executionSearch.complete).toBe(false)

    const twoRunParent = tempDir()
    const firstRun = '20260817T050707Z-aaaaaaa1'
    const secondRun = '20260817T050708Z-bbbbbbb2'
    writeV3Run(twoRunParent, { runId: firstRun })
    writeV3Run(twoRunParent, { runId: secondRun })
    const maxRuns = await listAt(twoRunParent, { maxRuns: 1 })
    expectTruncated(maxRuns.executionSearch, 'max-runs')
    expect(maxRuns.journal?.events?.length).toBeGreaterThan(0)
    const inspected = maxRuns.executionSearch.scope.inspectedRunIds
    const skipped = maxRuns.executionSearch.scope.skippedRunIds
    expect(inspected).toContain(opaqueRunId(skillRoot(twoRunParent), firstRun))
    expect(skipped).toContain(opaqueRunId(skillRoot(twoRunParent), secondRun))
    expect(JSON.stringify(maxRuns.executionSearch)).not.toContain(firstRun)
    expect(JSON.stringify(maxRuns.executionSearch)).not.toContain(twoRunParent)

    const emptyParent = tempDir()
    mkdirSync(featureRunsRoot(emptyParent), { recursive: true })
    const empty = await listAt(emptyParent)
    expect(empty.executionSearch.status).toBe('not-found-in-scope')
    expect(empty.executionSearch.inventoryComplete).toBe(false)
    expect(empty.executionSearch.status).not.toBe('captured')
    expect(empty.journal?.events ?? []).toEqual([])
    expect(empty.executionSearch.scope.sourceRootIds).toContain(opaqueRootId(skillRoot(emptyParent)))
    expect(empty.executionSearch.pageCount).toBe(0)
    expect(empty.executionSearch.itemCount).toBe(0)

    const absentParent = tempDir()
    const missingRoot = join(absentParent, 'missing-execution-root')
    const absent = await listAt(absentParent, { roots: [missingRoot] })
    expect(['identity-unresolved', 'not-found-in-scope']).toContain(absent.executionSearch.status)
    expect(absent.executionSearch.status).not.toBe('captured')
    expect(absent.executionSearch.complete).toBe(false)
    expect(absent.executionSearch.inventoryComplete).toBe(false)
    expect(absent.executionSearch.reason).toMatch(/not-found|missing|unresolved|root/i)

    const locatorParent = tempDir()
    const runDirectory = writeV3Run(locatorParent)
    const located = await listAt(locatorParent, {
      roots: [locatorParent],
      complaint: { featureKey: FEATURE, executionSources: [{ sourceKey: FEATURE, runDirectory }] },
    })
    expect(located.journal?.events?.length).toBeGreaterThan(0)
    expect(located.executionSearch.scope.inspectedRunIds)
      .toContain(opaqueRunId(locatorParent, runDirectory.split('/').at(-1)))

    const lookup = await lookupOf(maxRuns)
    const persisted = persistLookup(persistRoot, lookup)
    expect(lookup.executionSearch.status).toBe('truncated')
    expect(lookup.executionSearch.reason).toBe('max-runs')
    expect(persisted.lookup.executionSearch.status).toBe('truncated')
    expect(persisted.lookup.discoveredAttempts.length).toBeGreaterThan(0)
    expectUnknownNotCertified(lookup, persisted)

    const emptyLookup = await lookupOf(empty)
    mkdirSync(join(persistRoot, 'empty'), { recursive: true })
    const emptyPersisted = persistLookup(join(persistRoot, 'empty'), emptyLookup)
    expect(emptyLookup.executionSearch.status).toBe('not-found-in-scope')
    expectUnknownNotCertified(emptyLookup, emptyPersisted)

    const absentLookup = await lookupOf(absent)
    expect(absentLookup.executed?.status).toBe('unknown')
    expect(JSON.stringify(absentLookup)).not.toMatch(NO_TESTING)
  })
})

function joinSkill(parent, skill) {
  return `${parent}/${skill}`
}
