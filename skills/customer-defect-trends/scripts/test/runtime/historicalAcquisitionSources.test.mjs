import { mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { lookupHistoricalEvidence } from '../../lib/evidence/lookup.mjs'
import { createHistoricalAcquisitionBudget } from '../../lib/runtime/historicalAcquisitionBudget.mjs'
import { persistHistoricalFamilyReceipts } from '../../lib/runtime/historicalFamilyReceipts.mjs'
import {
  createHistoricalAcquisitionSources,
} from '../../lib/runtime/historicalAcquisitionSources.mjs'
import { FEATURE, SKILL, writeV3Run } from '../evidence/fixtures/executionSources.mjs'

const FAMILIES = ['confluence-page', 'portal-plan', 'xmind-attachment', 'planner-plan', 'execution-source']

const CUTOFF = '2026-01-15T00:00:00.000Z'
const LATER_TS = '2026-08-12T10:00:00.000Z'
const LATER_ID = 'journal-later-1'
const NOW = () => '2026-09-01T00:00:00.000Z'

function tempDir() {
  return mkdtempSync(join(tmpdir(), 'cdt-hist-acq-src-'))
}

function laterEvents() {
  return [{
    id: LATER_ID, unit_id: 'U', status: 'pass', attempt: 1,
    evidence: { notes: 'Target Release | 26.09' }, ts: LATER_TS,
  }]
}

function limitsOf(executionRoots) {
  return {
    requestCeiling: 120, elapsedMs: 900000, concurrency: 1, retryCeiling: 1,
    requestReservation: 12, providerCeilings: { 'execution-source': 48 },
    localLimits: {
      maxRuns: 30, maxFiles: 120, maxTotalBytes: 134217728, maxFileBytes: 8388608,
      maxSourceKeys: 12, maxFolders: 36,
    },
    historical: {
      runtimeMode: 'fixture',
      confluence: { allowedOrigin: 'http://127.0.0.1' },
      portal: { allowedOrigins: ['http://127.0.0.1'] },
      roots: { executionRoots },
    },
  }
}

function sourcesFor(executionRoots) {
  const budget = limitsOf(executionRoots)
  return createHistoricalAcquisitionSources({
    budget, requestBudget: createHistoricalAcquisitionBudget({ limits: budget }),
  })
}

describe('historical acquisition sources', () => {
  it('listExecutions returns v3 journal history when executionRoots is the skill directory', async () => {
    const parent = tempDir()
    writeV3Run(parent)
    const history = await sourcesFor([join(parent, SKILL)]).listExecutions({ featureKey: FEATURE })
    expect(history.journal?.events?.length).toBeGreaterThan(0)
    expect(history.manifest?.coverage_contract_version).toBe(3)
    expect(history.attempts).toEqual([])
  })

  it('listExecutions keeps later 26.09 source-text label on post-cutoff attempts', async () => {
    const parent = tempDir()
    const runDirectory = writeV3Run(parent, { events: laterEvents() })
    const sources = sourcesFor([join(parent, SKILL)])
    const history = await sources.listExecutions({
      featureKey: FEATURE,
      complaint: {
        featureKey: FEATURE,
        executionSources: [{ sourceKey: FEATURE, runDirectory }],
      },
    })
    const lookup = await lookupHistoricalEvidence({
      complaint: { key: 'BCIN-6936', featureKey: FEATURE },
      cutoffAt: CUTOFF,
      deps: { listExecutions: async () => history, now: NOW, config: { portal: { allowedOrigins: [] } } },
    })
    const later = lookup.laterEvidence[0]
    expect(later?.reason).toBe('postdates-cutoff')
    expect(later?.product?.version).toBe('26.09')
    expect(later?.id).toBe(LATER_ID)
    expect(later?.id).not.toBe('a-later-26.09')
    expect(later?.sourceId).toBe(FEATURE)
    expect(later?.finishedAt).toBe(LATER_TS)
  })

  it('historical publish retains later evidence instead of empty arrays when original runs exist', async () => {
    const parent = tempDir()
    const runDirectory = writeV3Run(parent, { events: laterEvents() })
    const captureRoot = join(parent, 'capture')
    const sources = sourcesFor([join(parent, SKILL)])
    const lookup = await lookupHistoricalEvidence({
      complaint: {
        key: 'BCIN-6936', featureKey: FEATURE,
        executionSources: [{ sourceKey: FEATURE, runDirectory }],
      },
      cutoffAt: CUTOFF,
      deps: {
        ...sources, now: NOW, config: { portal: { allowedOrigins: [] } },
        listExecutions: (input) => sources.listExecutions(input),
      },
    })
    const later = lookup.laterEvidence
    expect(later.length).toBeGreaterThan(0)
    expect(later[0].product?.version).toBe('26.09')
    expect(later[0].sourceId).toBe(FEATURE)
    expect(later.map((row) => row.id)).not.toContain('a-later-26.09')
    await persistHistoricalFamilyReceipts({
      captureRoot, keys: ['BCIN-6936'],
      prepared: [{ packet: { caseKey: 'BCIN-6936' }, lookup }],
      sourceManifest: {
        cases: [{
          caseKey: 'BCIN-6936',
          sourceFamilies: FAMILIES.map((family) => ({
            family, scope: 'BCIN-6936', locators: [], reason: null, nextAction: 'retrieve',
          })),
        }],
      },
    })
    expect(readdirSync(join(captureRoot, 'family-receipts', 'BCIN-6936'))).toHaveLength(5)
  })
})
