import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { computeAnalytics } from '../../lib/analytics/compute.mjs'
import { readAnalyticsSnapshot, writeAnalyticsSnapshot } from '../../lib/analytics/write.mjs'
import { freezeCensus, outcomeCensus } from '../analytics/fixtures/cohorts.mjs'
import { GOLDEN_CUTOFF_AT, freezeFindings, goldenFamilies } from '../analytics/fixtures/families.mjs'
import { approveAction } from '../../lib/prevention/approval.mjs'
import { buildPreventionDossier } from '../../lib/prevention/dossier.mjs'
import { freezeEvaluation } from '../../lib/prevention/evaluate.mjs'
import { measureAdoption } from '../../lib/prevention/adoption.mjs'
import {
  preventionActionsPath,
  preventionDir,
  preventionDossierPath,
  preventionEvaluationsPath,
  preventionMetricsPath,
  preventionTrialsPath,
} from '../../lib/prevention/paths.mjs'
import { startTrial } from '../../lib/prevention/trial.mjs'
import { verifyDetection } from '../../lib/prevention/verify.mjs'
import { withdrawClaim } from '../../lib/prevention/withdraw.mjs'
import {
  readPreventionSnapshot,
  writePreventionSnapshot,
} from '../../lib/prevention/write.mjs'
import { evaluationSpec, freeze } from './fixtures/evaluation.mjs'
import { approvalInput, trendsProposal } from './fixtures/proposal.mjs'
import { detectionReplay } from './fixtures/replay.mjs'

const LEAKAGE = /Acme Fixture Co|INC\d+|SN\d+|customfield_10355|hasServiceNowCase/
const SNAPSHOT = 'snap-s7-write'
const NAMES = Object.freeze(['Acme Fixture Co'])
const dirs = []
const BUDGET = freeze({
  scope: { artifacts: ['lib-a'] },
  effort: 3,
  timeBudget: 10,
  checkpoint: '2026-10-15T00:00:00.000Z',
})

const tempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-trends-prevention-write-'))
  dirs.push(dir)
  return dir
}

const approvedFrom = (overrides) => {
  const proposal = trendsProposal(overrides)
  return freeze(approveAction({
    proposal,
    approval: approvalInput(proposal),
  }).action)
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('prevention snapshot paths', () => {
  it('pins prevention files under the snapshot root', () => {
    const staging = tempRoot()
    expect(preventionDir(staging)).toBe(join(staging, 'prevention'))
    expect(preventionActionsPath(staging)).toBe(join(staging, 'prevention', 'actions.json'))
    expect(preventionTrialsPath(staging)).toBe(join(staging, 'prevention', 'trials.json'))
    expect(preventionEvaluationsPath(staging)).toBe(join(staging, 'prevention', 'evaluations.json'))
    expect(preventionMetricsPath(staging)).toBe(join(staging, 'prevention', 'metrics.json'))
    expect(preventionDossierPath(staging, 'prev-proposal-1')).toBe(
      join(staging, 'prevention', 'dossiers', 'prev-proposal-1.json'),
    )
  })

  it('rejects unsafe actionId so dossier files cannot leak outside the snapshot', () => {
    const staging = tempRoot()
    expect(() => preventionDossierPath(staging, '../escape')).toThrow(/unsafe/)
    expect(() => preventionDossierPath(staging, 'a/b')).toThrow(/unsafe/)
    expect(() => preventionDossierPath(staging, 'a\\b')).toThrow(/unsafe/)
  })
})

describe('writePreventionSnapshot same-snapshot pin', () => {
  it('QNT-15 dossier/trial snapshot shows one active trial, backlog, budget/checkpoint, withdrawn claim with history retained', async () => {
    const staging = tempRoot()
    const detection = approvedFrom()
    const second = approvedFrom({
      proposalId: 'prev-proposal-2',
      digest: 'gap-miner-digest-bbb',
      evidenceDigest: 'evidence-digest-bbb',
    })
    const started = startTrial({
      actions: freeze([detection, second]),
      candidate: freeze({ ...detection, access: { available: true } }),
      budget: BUDGET,
    })
    const withdrawn = withdrawClaim({
      action: second,
      reason: 'contradictory-replay',
      evidence: freeze({ note: 'replay failed' }),
    })
    const actions = freeze([started.action, withdrawn.action])
    const queue = { active: started.action, backlog: [withdrawn.action] }
    const verification = verifyDetection({ action: detection, replay: detectionReplay() })
    const dossiers = [
      buildPreventionDossier({
        action: started.action,
        verification,
        trial: queue,
        names: NAMES,
      }),
      buildPreventionDossier({
        action: withdrawn.action,
        trial: queue,
        names: NAMES,
      }),
    ]
    const paths = await writePreventionSnapshot(staging, {
      actions,
      trials: queue,
      dossiers,
    })
    expect(paths).toContain(preventionActionsPath(staging))
    expect(paths).toContain(preventionTrialsPath(staging))
    expect(paths).toContain(preventionDossierPath(staging, detection.actionId))
    expect(existsSync(preventionDossierPath(staging, detection.actionId))).toBe(true)
    const loaded = await readPreventionSnapshot(staging)
    expect(loaded.trials.active.actionId).toBe(detection.actionId)
    expect(loaded.trials.active.budget).toEqual(BUDGET)
    expect(loaded.trials.active.budget.checkpoint).toBe(BUDGET.checkpoint)
    expect(loaded.trials.backlog.map((row) => row.actionId)).toEqual([second.actionId])
    const withdrawnDossier = loaded.dossiers.find((row) => row.actionId === second.actionId)
    expect(withdrawnDossier.currentClaim.status).toBe('withdrawn')
    expect(withdrawnDossier.history).toEqual(expect.arrayContaining([
      expect.objectContaining({ type: 'withdrawal', reason: 'contradictory-replay' }),
    ]))
    expect(JSON.stringify(loaded)).not.toMatch(/"effective"/)
    expect(JSON.stringify(loaded)).not.toMatch(LEAKAGE)
  })

  it('QNT-16 written adoption membership includes every eligible subsequent artifact and frozen evaluation fields round-trip', async () => {
    const staging = tempRoot()
    const action = approvedFrom()
    const eligibleSubsequent = freeze([
      { artifactId: 'a1' },
      { artifactId: 'a2' },
      { artifactId: 'a3' },
      { artifactId: 'a4' },
      { artifactId: 'a5' },
    ])
    const applied = freeze([{ artifactId: 'a1' }, { artifactId: 'a2' }])
    const unknownIds = freeze(['a5'])
    const adoption = measureAdoption({
      eligibleSubsequent,
      applied,
      unknownIds,
      snapshotId: SNAPSHOT,
    })
    const frozen = freezeEvaluation(evaluationSpec())
    const dossier = buildPreventionDossier({
      action,
      adoption,
      evaluation: frozen.evaluation,
      names: NAMES,
    })
    await writePreventionSnapshot(staging, {
      actions: [action],
      evaluations: frozen.evaluation,
      metrics: [adoption],
      dossiers: [dossier],
    })
    const loaded = await readPreventionSnapshot(staging)
    expect(loaded.metrics[0].metricId).toBe('control-adoption')
    expect(loaded.metrics[0].denominator.ids).toEqual(['a1', 'a2', 'a3', 'a4', 'a5'])
    expect(loaded.metrics[0].denominator.ids).toContain('a5')
    expect(loaded.evaluations.frozen).toBe(true)
    expect(loaded.evaluations.observationHorizon).toBe(60)
    expect(loaded.evaluations.adoptionStart).toBe(frozen.evaluation.adoptionStart)
    expect(loaded.evaluations.checkpoint).toBe(frozen.evaluation.checkpoint)
    expect(loaded.evaluations.exposureUnit).toBe(frozen.evaluation.exposureUnit)
    expect(loaded.dossiers[0].adoption.denominatorIds).toEqual(['a1', 'a2', 'a3', 'a4', 'a5'])
    expect(JSON.stringify(loaded)).not.toMatch(LEAKAGE)
  })

  it('missing prevention files read back as null or empty lists', async () => {
    const staging = tempRoot()
    const loaded = await readPreventionSnapshot(staging)
    expect(loaded.actions).toBeNull()
    expect(loaded.trials).toBeNull()
    expect(loaded.evaluations).toBeNull()
    expect(loaded.metrics).toBeNull()
    expect(loaded.dossiers).toEqual([])
  })
})

describe('writeAnalyticsSnapshot prevention wiring', () => {
  it('persists prevention when computeAnalytics prevention input is present without changing metric arithmetic', async () => {
    const staging = tempRoot()
    const findings = freezeFindings(goldenFamilies())
    const census = freezeCensus(outcomeCensus())
    const baseInput = {
      findings,
      census,
      snapshotId: SNAPSHOT,
      cutoffAt: GOLDEN_CUTOFF_AT,
      sourceDigests: { findings: 'abc' },
    }
    const action = approvedFrom()
    const verification = verifyDetection({ action, replay: detectionReplay() })
    const prevention = freeze({
      actions: [{ ...action, verification }],
      asOf: '2026-09-11T00:00:00.000Z',
      names: NAMES,
    })
    const base = computeAnalytics(baseInput)
    const withPrevention = computeAnalytics({ ...baseInput, prevention })
    expect(withPrevention.metrics).toEqual(base.metrics)
    expect(base.prevention).toBeUndefined()
    expect(withPrevention.prevention.actions[0].actionId).toBe(action.actionId)
    const paths = await writeAnalyticsSnapshot(staging, withPrevention)
    expect(paths).toContain(preventionActionsPath(staging))
    expect(paths).toContain(preventionMetricsPath(staging))
    const loaded = await readAnalyticsSnapshot(staging)
    expect(loaded.prevention.actions[0].actionId).toBe(action.actionId)
    expect(JSON.stringify(loaded.prevention)).not.toMatch(LEAKAGE)
  })

  it('analytics-only writes still succeed without a prevention bundle', async () => {
    const staging = tempRoot()
    await writeAnalyticsSnapshot(staging, {
      absent: true,
      snapshotId: SNAPSHOT,
      reason: 'analytics-input-absent',
    })
    const loaded = await readAnalyticsSnapshot(staging)
    expect(loaded.metrics).not.toBeNull()
    const prevention = await readPreventionSnapshot(staging)
    expect(prevention.actions).toBeNull()
    expect(prevention.dossiers).toEqual([])
  })
})
