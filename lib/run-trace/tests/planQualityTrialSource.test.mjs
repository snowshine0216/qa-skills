import { mkdtempSync, mkdirSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createPlanQualityTrialSource, planQualityDashboardKey } from '../planQualityTrialSource.mjs'

const roots = []
const identity = Object.freeze({ campaign: 'golden-backtest-v1', case_id: 'BCVE-6124', lane: 'unified', trial: 1, attempt: 1 })
const json = value => `${JSON.stringify(value, null, 2)}\n`
const writeJson = (path, value) => {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, json(value))
}

const fixture = (mutate = () => {}) => {
  const mainRoot = mkdtempSync(join(tmpdir(), 'plan-quality-source-'))
  roots.push(mainRoot)
  const campaignRoot = join(mainRoot, 'output/plan-quality', identity.campaign)
  const attemptRoot = join(campaignRoot, 'trials', identity.case_id, identity.lane, 'trial-1', 'attempt-1')
  const qpoRunDir = join(attemptRoot, 'qpo')
  mkdirSync(qpoRunDir, { recursive: true })
  writeJson(join(mainRoot, 'skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns', identity.campaign, 'campaign.json'), {
    campaign_id: identity.campaign,
    output_root: `output/plan-quality/${identity.campaign}`,
    cases: [identity.case_id],
    lanes: { [identity.lane]: { trials_required: 3 } },
    canaries: [{ case_id: identity.case_id, lane: identity.lane, trial: 1, attempt: 1 }],
  })
  writeJson(join(campaignRoot, 'inputs.lock.json'), {
    schema_version: 2,
    campaign_id: identity.campaign,
    cases: { [identity.case_id]: { lanes: { [identity.lane]: {} } } },
  })
  writeJson(join(campaignRoot, 'campaign-state.json'), {
    attempts: {
      [`${identity.case_id}/${identity.lane}/1/1`]: {
        identity,
        stage: 'qpo_paused',
        status: 'qpo_paused',
        terminal: false,
        qpo_run_id: realpathSync(qpoRunDir),
      },
    },
  })
  writeJson(join(attemptRoot, 'workspace.json'), { identity, qpo_run_id: realpathSync(qpoRunDir) })
  writeJson(join(qpoRunDir, 'run.json'), {
    run_key: 'run-key-1',
    started_at: '2026-08-12T00:00:00.000Z',
    finalized_at: null,
    version_at_start: '0.15.90.0',
    git_sha: 'abc123',
    flags: [],
    frozen_evidence: { lane: identity.lane, trial: identity.trial },
  })
  writeJson(join(qpoRunDir, 'task.json'), {
    run_key: 'run-key-1',
    feature_id: identity.case_id,
    frozen_evidence: { lane: identity.lane, trial: identity.trial },
  })
  mutate({ mainRoot, campaignRoot, attemptRoot, qpoRunDir })
  return { mainRoot, campaignRoot, attemptRoot, qpoRunDir }
}

afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

describe('plan-quality trial source', () => {
  it('rejects identity segments containing the synthetic-key delimiter', () => {
    expect(() => planQualityDashboardKey({ ...identity, campaign: 'a--b' })).toThrow(/reserved delimiter/i)
    expect(() => planQualityDashboardKey({ ...identity, lane: 'c--d' })).toThrow(/reserved delimiter/i)
  })

  it('lists and resolves one validated unscored canary coordinate', () => {
    const value = fixture()
    const source = createPlanQualityTrialSource({ repositoryRoot: value.mainRoot })
    const result = source.list({ mainRoot: value.mainRoot })

    expect(result.errors).toEqual([])
    expect(result.entries).toHaveLength(1)
    expect(result.entries[0]).toMatchObject({
      sourceKind: 'plan-quality-trial',
      dashboardKey: 'pq-golden-backtest-v1--BCVE-6124--unified--t1--a1',
      runDir: realpathSync(value.qpoRunDir),
      readOnly: true,
      identity: { ...identity, reporting_role: 'canary', canonical_status: 'unscored_canary', terminal: false, scored: false },
      indexRow: { skill: 'qa-plan-orchestrator', feature: identity.case_id, status: 'qpo_paused' },
    })
    expect(source.resolve({ mainRoot: value.mainRoot }, {
      skill: 'qa-plan-orchestrator', feature: identity.case_id, runId: planQualityDashboardKey(identity),
    })).toMatchObject({ runDir: realpathSync(value.qpoRunDir), readOnly: true })
  })

  it.each([
    ['campaign state identity', ({ campaignRoot }) => writeJson(join(campaignRoot, 'campaign-state.json'), { attempts: { 'BCVE-6124/unified/1/1': { identity: { ...identity, attempt: 2 }, stage: 'qpo_paused', qpo_run_id: '/wrong' } } })],
    ['workspace binding', ({ attemptRoot }) => writeJson(join(attemptRoot, 'workspace.json'), { identity, qpo_run_id: '/foreign/qpo' })],
    ['QPO run identity', ({ qpoRunDir }) => writeJson(join(qpoRunDir, 'task.json'), { run_key: 'other', feature_id: identity.case_id, frozen_evidence: { lane: identity.lane, trial: 1 } })],
    ['aliased QPO directory', ({ qpoRunDir }) => {
      const target = `${qpoRunDir}-real`
      mkdirSync(target)
      rmSync(qpoRunDir, { recursive: true })
      symlinkSync(target, qpoRunDir, 'dir')
    }],
  ])('rejects a mismatched or aliased %s', (_label, mutate) => {
    const value = fixture(mutate)
    const result = createPlanQualityTrialSource({ repositoryRoot: value.mainRoot }).list({ mainRoot: value.mainRoot })

    expect(result.entries).toEqual([])
    expect(result.errors.join(' ')).toMatch(/rejected/i)
  })

  it('rejects an otherwise self-consistent trial outside the configured bound', () => {
    const value = fixture(({ campaignRoot, attemptRoot }) => {
      const boundedIdentity = { ...identity, trial: 99 }
      const trialRoot = dirname(attemptRoot)
      const movedTrialRoot = join(dirname(trialRoot), 'trial-99')
      renameSync(trialRoot, movedTrialRoot)
      const movedAttempt = join(movedTrialRoot, 'attempt-1')
      const movedQpo = join(movedAttempt, 'qpo')
      writeJson(join(campaignRoot, 'campaign-state.json'), { attempts: {
        'BCVE-6124/unified/99/1': { identity: boundedIdentity, status: 'qpo_paused', terminal: false, qpo_run_id: realpathSync(movedQpo) },
      } })
      writeJson(join(movedAttempt, 'workspace.json'), { identity: boundedIdentity, qpo_run_id: realpathSync(movedQpo) })
      writeJson(join(movedQpo, 'run.json'), {
        run_key: 'run-key-99', frozen_evidence: { lane: identity.lane, trial: 99 },
      })
      writeJson(join(movedQpo, 'task.json'), {
        run_key: 'run-key-99', feature_id: identity.case_id, frozen_evidence: { lane: identity.lane, trial: 99 },
      })
    })

    const result = createPlanQualityTrialSource({ repositoryRoot: value.mainRoot }).list({ mainRoot: value.mainRoot })
    expect(result.entries).toEqual([])
    expect(result.errors.join(' ')).toMatch(/configured trial bound/i)
  })

  it('does not treat a historical canary as measured', () => {
    const value = fixture(({ mainRoot }) => {
      writeJson(join(mainRoot, 'skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns', identity.campaign, 'campaign.json'), {
        campaign_id: identity.campaign, output_root: `output/plan-quality/${identity.campaign}`,
        cases: [identity.case_id], lanes: { unified: { trials_required: 3 } },
        canaries: [{ case_id: identity.case_id, lane: identity.lane, trial: 1, attempt: 3 }],
        historical_canaries: [{ case_id: identity.case_id, lane: identity.lane, trial: 1, attempt: 1 }],
      })
    })
    const [entry] = createPlanQualityTrialSource({ repositoryRoot: value.mainRoot }).list({ mainRoot: value.mainRoot }).entries
    expect(entry).toMatchObject({
      identity: { reporting_role: 'historical_canary', canonical_status: 'unscored_canary', scored: false },
      indexRow: { reporting_role: 'historical_canary', canonical_status: 'unscored_canary', scored: false },
    })
  })

  it('never infers that a measured attempt is scored from exact state alone', () => {
    const value = fixture(({ mainRoot, campaignRoot }) => {
      writeJson(join(mainRoot, 'skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns', identity.campaign, 'campaign.json'), {
        campaign_id: identity.campaign, output_root: `output/plan-quality/${identity.campaign}`,
        cases: [identity.case_id], lanes: { unified: { trials_required: 3 } }, canaries: [],
      })
      writeJson(join(campaignRoot, 'campaign-state.json'), { attempts: {
        'BCVE-6124/unified/1/1': { identity, status: 'qpo_completed', terminal: true, exact: 'valid',
          qpo_run_id: realpathSync(join(campaignRoot, 'trials/BCVE-6124/unified/trial-1/attempt-1/qpo')) },
      } })
    })

    const [entry] = createPlanQualityTrialSource({ repositoryRoot: value.mainRoot }).list({ mainRoot: value.mainRoot }).entries
    expect(entry).toMatchObject({
      identity: { reporting_role: 'measured', canonical_status: 'not_yet_scored', scored: false },
      indexRow: { canonical_status: 'not_yet_scored', scored: false },
    })
  })

  it.each([
    ['trial alias', ({ attemptRoot }) => renameSync(dirname(attemptRoot), join(dirname(dirname(attemptRoot)), 'trial-01'))],
    ['attempt alias', ({ attemptRoot }) => renameSync(attemptRoot, join(dirname(attemptRoot), 'attempt-01'))],
  ])('rejects a leading-zero %s', (_label, mutate) => {
    const value = fixture(mutate)
    expect(createPlanQualityTrialSource({ repositoryRoot: value.mainRoot }).list({ mainRoot: value.mainRoot }).entries).toEqual([])
  })
})
