import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { computeAnalytics } from '../../lib/analytics/compute.mjs'
import { describeTwoByTwo } from '../../lib/analytics/findings.mjs'
import { readAnalyticsSnapshot, writeAnalyticsSnapshot } from '../../lib/analytics/write.mjs'
import { goldenTwoByTwoRows } from '../analytics/fixtures/contrasts.mjs'
import { freezeCensus, outcomeCensus } from '../analytics/fixtures/cohorts.mjs'
import { GOLDEN_CUTOFF_AT, freezeFindings, goldenFamilies } from '../analytics/fixtures/families.mjs'
import { buildDriverDossier } from '../../lib/investigation/dossier.mjs'
import { freezeRegistry } from '../../lib/investigation/hypotheses.mjs'
import { summarizeBatch } from '../../lib/investigation/batch.mjs'
import {
  analyticsContrastsPath,
  investigationBatchPath,
  investigationDir,
  investigationDossierPath,
  investigationFindingsPath,
  investigationHypothesesPath,
} from '../../lib/investigation/paths.mjs'
import {
  readInvestigationSnapshot,
  writeInvestigationSnapshot,
} from '../../lib/investigation/write.mjs'
import { classifyDriverClaim } from '../../lib/investigation/proof.mjs'
import { failedCounterfactualLedger } from './fixtures/cda.mjs'

const LEAKAGE = /Acme Fixture Co|INC\d+|SN\d+|customfield_10355|hasServiceNowCase/
const CAUSAL = /caused|causal|driver-ranked/i
const SNAPSHOT = 'snap-s6-write'
const NAMES = Object.freeze(['Acme Fixture Co'])
const dirs = []

const tempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-trends-investigation-write-'))
  dirs.push(dir)
  return dir
}

const repairOnly = Object.freeze([Object.freeze({ id: 'pr-99', kind: 'repair' })])

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const leakedFinding = () => {
  const finding = describeTwoByTwo({ rows: goldenTwoByTwoRows() })
  const claim = classifyDriverClaim({
    finding,
    ledger: failedCounterfactualLedger(),
    linkedChanges: repairOnly,
  })
  return buildDriverDossier({
    finding,
    claim,
    familyId: 'fam-width',
    names: NAMES,
    evidence: Object.freeze({
      notes: 'password: secret\nAuthorization: Bearer abc\nAcme Fixture Co INC12345 SN999',
    }),
    nextAction: 'ask Acme Fixture Co about INC12345',
    costs: Object.freeze({ query: 1, note: 'password: secret' }),
  })
}

describe('investigation snapshot paths', () => {
  it('pins investigation and contrasts files under the snapshot root', () => {
    const staging = tempRoot()
    expect(investigationDir(staging)).toBe(join(staging, 'investigation'))
    expect(investigationHypothesesPath(staging)).toBe(join(staging, 'investigation', 'hypotheses.json'))
    expect(investigationFindingsPath(staging)).toBe(join(staging, 'investigation', 'findings.json'))
    expect(investigationBatchPath(staging)).toBe(join(staging, 'investigation', 'batch.json'))
    expect(analyticsContrastsPath(staging)).toBe(join(staging, 'analytics', 'contrasts.json'))
    expect(investigationDossierPath(staging, 'fam-width')).toBe(
      join(staging, 'investigation', 'dossiers', 'fam-width.json'),
    )
  })

  it('rejects unsafe familyId so dossier files cannot leak outside the snapshot', () => {
    const staging = tempRoot()
    expect(() => investigationDossierPath(staging, '../escape')).toThrow(/unsafe/)
    expect(() => investigationDossierPath(staging, 'a/b')).toThrow(/unsafe/)
    expect(() => investigationDossierPath(staging, 'a\\b')).toThrow(/unsafe/)
  })
})

describe('writeInvestigationSnapshot same-snapshot pin', () => {
  it('written investigation findings round-trip with no leakage of names/INC/SN', async () => {
    const staging = tempRoot()
    const finding = describeTwoByTwo({ rows: goldenTwoByTwoRows() })
    const hypotheses = freezeRegistry({
      cohortId: 'cohort-90d',
      window: { days: 90, asOf: '2026-06-01T00:00:00.000Z' },
    })
    const batch = summarizeBatch({
      selected: Object.freeze([{ familyId: 'fam-width' }]),
      cases: Object.freeze([{ familyId: 'fam-width', status: 'inconclusive' }]),
      costs: Object.freeze({ query: 1 }),
    })
    const dossier = leakedFinding()
    const contrasts = { twoByTwo: finding.table }
    const paths = await writeInvestigationSnapshot(staging, {
      hypotheses,
      findings: { twoByTwo: finding },
      batch,
      dossiers: [dossier],
      contrasts,
    })
    expect(paths).toContain(investigationHypothesesPath(staging))
    expect(paths).toContain(investigationFindingsPath(staging))
    expect(paths).toContain(investigationBatchPath(staging))
    expect(paths).toContain(analyticsContrastsPath(staging))
    expect(paths).toContain(investigationDossierPath(staging, 'fam-width'))
    expect(existsSync(investigationDossierPath(staging, 'fam-width'))).toBe(true)
    const loaded = await readInvestigationSnapshot(staging)
    expect(loaded.findings.twoByTwo.claimKind).toBe('association')
    expect(loaded.findings.twoByTwo.table.riskRatio).toBe(6)
    expect(loaded.hypotheses.frozen).toBe(true)
    expect(loaded.batch.nextBatch).toBe('review-required')
    expect(loaded.dossiers).toHaveLength(1)
    expect(loaded.dossiers[0].familyId).toBe('fam-width')
    expect(loaded.contrasts.twoByTwo.riskRatio).toBe(6)
    expect(JSON.stringify(loaded.findings)).not.toMatch(CAUSAL)
    expect(JSON.stringify(loaded)).not.toMatch(LEAKAGE)
    expect(JSON.stringify(loaded)).not.toContain('secret')
    expect(JSON.stringify(loaded)).not.toContain('Bearer abc')
  })

  it('missing investigation files read back as null or empty lists', async () => {
    const staging = tempRoot()
    const loaded = await readInvestigationSnapshot(staging)
    expect(loaded.hypotheses).toBeNull()
    expect(loaded.findings).toBeNull()
    expect(loaded.batch).toBeNull()
    expect(loaded.contrasts).toBeNull()
    expect(loaded.dossiers).toEqual([])
  })
})

describe('writeAnalyticsSnapshot investigation wiring', () => {
  it('QNT-12 persists contrasts and investigation when computeAnalytics findings are present', async () => {
    const staging = tempRoot()
    const finding = describeTwoByTwo({ rows: goldenTwoByTwoRows() })
    const analytics = computeAnalytics({
      findings: freezeFindings(goldenFamilies()),
      census: freezeCensus(outcomeCensus()),
      snapshotId: SNAPSHOT,
      cutoffAt: GOLDEN_CUTOFF_AT,
      sourceDigests: { findings: 'abc' },
      contrastRows: goldenTwoByTwoRows(),
      hypotheses: { cohortId: 'cohort-90d' },
      investigation: {
        batch: {
          selected: Object.freeze([{ familyId: 'fam-width' }]),
          cases: Object.freeze([]),
          costs: Object.freeze({ query: 1 }),
        },
        dossiers: [leakedFinding()],
      },
    })
    const paths = await writeAnalyticsSnapshot(staging, analytics)
    expect(paths).toContain(analyticsContrastsPath(staging))
    expect(paths).toContain(investigationFindingsPath(staging))
    expect(paths).toContain(investigationHypothesesPath(staging))
    expect(paths).toContain(investigationBatchPath(staging))
    const loaded = await readInvestigationSnapshot(staging)
    expect(loaded.findings.twoByTwo.table.riskRatio).toBe(6)
    expect(loaded.findings.twoByTwo.claimKind).toBe('association')
    expect(JSON.stringify(loaded.findings)).not.toMatch(CAUSAL)
    expect(JSON.stringify(loaded)).not.toMatch(LEAKAGE)
    const analyticsLoaded = await readAnalyticsSnapshot(staging)
    expect(analyticsLoaded.findings.twoByTwo.table.riskRatio).toBe(finding.table.riskRatio)
    expect(JSON.stringify(analyticsLoaded)).not.toMatch(LEAKAGE)
  })

  it('QNT-12 analytics-only writes still succeed without an investigation bundle', async () => {
    const staging = tempRoot()
    await writeAnalyticsSnapshot(staging, {
      absent: true,
      snapshotId: SNAPSHOT,
      reason: 'analytics-input-absent',
    })
    const loaded = await readAnalyticsSnapshot(staging)
    expect(loaded.metrics).not.toBeNull()
    const investigation = await readInvestigationSnapshot(staging)
    expect(investigation.findings).toBeNull()
    expect(investigation.dossiers).toEqual([])
    expect(JSON.stringify(loaded.metrics)).not.toMatch(LEAKAGE)
  })
})
