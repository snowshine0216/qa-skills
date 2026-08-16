import { existsSync, lstatSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startServer } from '../server.mjs'
import { trialStatusTone } from '../static/views/run-banners.mjs'

const identity = Object.freeze({ campaign: 'golden-backtest-v1', case_id: 'BCVE-6124', lane: 'unified', trial: 1, attempt: 1 })
const runId = 'pq-golden-backtest-v1--BCVE-6124--unified--t1--a1'
const json = value => `${JSON.stringify(value, null, 2)}\n`
const writeJson = (path, value) => {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, json(value))
}
const snapshotTree = root => readdirSync(root, { recursive: true })
  .map(path => join(root, path))
  .filter(path => lstatSync(path).isFile())
  .sort()
  .map(path => ({ path: path.slice(root.length + 1), bytes: readFileSync(path).toString('base64'), modified: lstatSync(path).mtimeMs }))

let mainRoot
let qpoRunDir
let server
let base

beforeAll(async () => {
  mainRoot = mkdtempSync(join(tmpdir(), 'plan-quality-dashboard-'))
  const campaignRoot = join(mainRoot, 'output/plan-quality', identity.campaign)
  const attemptRoot = join(campaignRoot, 'trials', identity.case_id, identity.lane, 'trial-1', 'attempt-1')
  qpoRunDir = join(attemptRoot, 'qpo')
  mkdirSync(join(qpoRunDir, 'context'), { recursive: true })
  writeJson(join(campaignRoot, 'inputs.lock.json'), {
    schema_version: 2,
    campaign_id: identity.campaign,
    cases: { [identity.case_id]: { lanes: { [identity.lane]: {} } } },
  })
  writeJson(join(campaignRoot, 'campaign-state.json'), {
    attempts: {
      'BCVE-6124/unified/1/1': { identity, stage: 'qpo_paused', status: 'qpo_paused', terminal: false, qpo_run_id: realpathSync(qpoRunDir) },
    },
  })
  writeJson(join(attemptRoot, 'workspace.json'), { identity, qpo_run_id: realpathSync(qpoRunDir) })
  writeJson(join(qpoRunDir, 'run.json'), {
    run_key: 'trial-run-key',
    started_at: '2026-08-12T00:00:00.000Z',
    updated_at: '2026-08-12T01:00:00.000Z',
    finalized_at: null,
    version_at_start: '0.15.90.0',
    git_sha: 'abc123',
    flags: [],
    frozen_evidence: { lane: identity.lane, trial: 1 },
  })
  writeJson(join(qpoRunDir, 'task.json'), {
    run_key: 'trial-run-key',
    feature_id: identity.case_id,
    current_phase: 'phase_5a_review_refactor',
    frozen_evidence: { lane: identity.lane, trial: 1 },
  })
  writeFileSync(join(qpoRunDir, 'trace.jsonl'), [
    { kind: 'stage', stage: 'phase5a', attempt: 1, lifecycle: 'open', ts: '2026-08-12T00:59:00.000Z', error: null },
    { kind: 'stage', stage: 'phase5a', attempt: 1, lifecycle: 'fail', ts: '2026-08-12T01:00:00.000Z', error: 'validator failed' },
  ].map(JSON.stringify).join('\n') + '\n')
  writeFileSync(join(qpoRunDir, 'cost_events.jsonl'), [
    { kind: 'start', stage: 'phase5a', attempt: 1, timestamp: '2026-08-12T00:59:00.000Z', lifecycle: 'open' },
    { kind: 'end', stage: 'phase5a', attempt: 1, timestamp: '2026-08-12T01:00:00.000Z', lifecycle: 'fail' },
  ].map(JSON.stringify).join('\n') + '\n')
  writeFileSync(join(qpoRunDir, 'context/validator_feedback.md'), '# validator feedback\nfailed checkpoint\n')
  mkdirSync(join(campaignRoot, 'trials', identity.case_id, identity.lane, 'trial-2', 'attempt-1', 'qpo'), { recursive: true })
  server = startServer({ mainRoot, port: 0 })
  if (!server.listening) await once(server, 'listening')
  base = `http://127.0.0.1:${server.address().port}`
})

afterAll(async () => {
  if (server?.listening) await new Promise(resolve => server.close(resolve))
  rmSync(mainRoot, { recursive: true, force: true })
})

const get = path => fetch(`${base}${path}`)

describe('plan-quality trial dashboard routes', () => {
  it.each([
    ['qpo_paused', 'red'], ['qpo_halted', 'red'], ['failed', 'red'], ['invalid', 'red'],
    ['qpo_completed', 'green'], ['unknown_future_state', null],
  ])('renders trial status %s with the expected tone', (status, tone) => {
    expect(trialStatusTone(status)).toBe(tone)
  })

  it('lists the paused canary once and resolves its in-memory detail report', async () => {
    const index = await get('/api/index').then(response => response.json())
    expect(index.source_errors).toHaveLength(1)
    expect(index.source_errors[0]).toMatch(/--t2--a1 rejected/i)
    const matches = index.l0.features.flatMap(feature => feature.runs).filter(run => run.run_id === runId)
    expect(matches).toHaveLength(1)
    expect(matches[0]).toMatchObject({
      source_kind: 'plan-quality-trial', campaign: identity.campaign, lane: 'unified', trial: 1, attempt: 1,
      reporting_role: 'historical_canary', canonical_status: 'unscored_canary', status: 'qpo_paused', read_only: true,
    })

    const response = await get(`/api/run/qa-plan-orchestrator/${identity.case_id}/${runId}`)
    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body.source).toBe('recomputed_absent')
    expect(body.detail.run).toMatchObject({
      skill: 'qa-plan-orchestrator', feature: identity.case_id, run_id: runId,
      source_kind: 'plan-quality-trial', reporting_role: 'historical_canary', canonical_status: 'unscored_canary',
      trial_status: 'qpo_paused', read_only: true,
    })
    expect(body.detail.phases.find(phase => phase.stage === 'phase5a').errors.recorded[0].error).toBe('validator failed')
    expect(existsSync(join(qpoRunDir, 'run_report.json'))).toBe(false)
  })

  it('serves confined artifacts and writes annotations only outside the trial', async () => {
    const before = snapshotTree(qpoRunDir)
    const artifact = await get(`/api/artifact?skill=qa-plan-orchestrator&feature=${identity.case_id}&run=${runId}&path=context%2Fvalidator_feedback.md`)
    expect(artifact.status).toBe(200)
    expect(await artifact.text()).toContain('failed checkpoint')
    expect((await get(`/api/artifact?skill=qa-plan-orchestrator&feature=${identity.case_id}&run=${runId}&path=..%2Fworkspace.json`)).status).toBe(403)

    const annotation = await fetch(`${base}/api/annotate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        target: { skill: 'qa-plan-orchestrator', feature: identity.case_id, run_id: runId, kind: 'run', ref: null },
        severity: 'error', body: 'paused canary needs review',
      }),
    })
    expect(annotation.status).toBe(201)
    expect(readFileSync(join(mainRoot, 'output/.annotations/qa-plan-orchestrator', identity.case_id, `${runId}.jsonl`), 'utf8')).toContain('paused canary needs review')
    expect(existsSync(join(qpoRunDir, 'run_report.json'))).toBe(false)
    expect(snapshotTree(qpoRunDir)).toEqual(before)
  })
})
