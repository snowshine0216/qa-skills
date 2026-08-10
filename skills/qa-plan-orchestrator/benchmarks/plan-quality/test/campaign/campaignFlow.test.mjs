import { access, mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { command, fixtureDir, invoke } from './campaignCliProcessSupport.mjs'

const campaign = ['--campaign', 'golden-backtest-v1']
const liveBoundaries = ['jira', 'github', 'confluence', 'figma', 'research', 'qpo', 'semantic']
const expectSuccess = (result, status) => {
  expect({ status: result.status, stderr: result.stderr }).toEqual({ status: 0, stderr: '' })
  expect(result.stdout).toContain(status)
}

const runFixtureFlow = env => {
  expectSuccess(invoke(env, ['prepare', ...campaign]), 'INPUTS_PREPARED')
  expectSuccess(invoke(env, ['verify', ...campaign, '--inputs-only']), 'INPUTS_VALID')
  expectSuccess(invoke(env, command('run', 1)), 'QPO_PAUSED')
  expectSuccess(invoke(env, command('resume', 1)), 'QPO_TRIAL_COMPLETE')
  expectSuccess(invoke(env, command('evaluate', 1)), 'EVALUATION_COMPLETE')
  expectSuccess(invoke(env, ['report', ...campaign]), 'REPORT_READY')
}

describe('campaign CLI six-command acceptance flow', () => {
  it('keeps one attempt recoverable from QPO pause through issued exact then semantic receipts', async () => {
    const sandbox = await mkdtemp(join(tmpdir(), 'plan-quality-six-command-'))
    const output = join(sandbox, 'output')
    runFixtureFlow({ PLAN_QUALITY_FIXTURES_DIR: fixtureDir, PLAN_QUALITY_OUTPUT_ROOT: output })

    const trialRoot = join(output, 'trials/BCVE-6124/cutoff_clean/trial-1/attempt-1')
    const evaluationRoot = join(output, 'evaluations/BCVE-6124/cutoff_clean/trial-1/attempt-1')
    const [events, binding, materialization, issued, reconciliation, report, boundarySelections] = await Promise.all([
      readFile(join(output, 'events.jsonl'), 'utf8').then(value => value.trim().split('\n').map(JSON.parse)),
      readFile(join(trialRoot, 'qpo-binding.json'), 'utf8').then(JSON.parse),
      readFile(join(trialRoot, 'approved-inputs/materialization.receipt.json'), 'utf8').then(JSON.parse),
      readFile(join(evaluationRoot, 'issued-receipts.json'), 'utf8').then(JSON.parse),
      readFile(join(evaluationRoot, 'reconciliation.json'), 'utf8').then(JSON.parse),
      readFile(join(output, 'reports/preliminary.json'), 'utf8').then(JSON.parse),
      readFile(join(output, 'fixture-boundary-selections.jsonl'), 'utf8').then(value => value.trim().split('\n').map(JSON.parse)),
    ])

    expect(events.map(row => row.type)).toEqual(expect.arrayContaining(['attempt_started', 'qpo_paused', 'qpo_resume_authorized', 'qpo_bound', 'qpo_completed', 'evaluation_started', 'exact_issued', 'evaluation_terminal']))
    expect(boundarySelections.findIndex(row => row.boundary === 'exact')).toBeLessThan(boundarySelections.findIndex(row => row.boundary === 'semantic'))
    expect(binding.identity).toMatchObject({ campaign: 'golden-backtest-v1', case_id: 'BCVE-6124', lane: 'cutoff_clean', trial: 1, attempt: 1 })
    expect(materialization).toMatchObject({ issuer: 'plan-quality-input-materializer', status: 'issued', no_replace: true, identity: binding.identity })
    expect(materialization.files.length).toBeGreaterThan(0)
    expect(materialization.files.every(row => row.original.digest === row.materialized.digest)).toBe(true)
    expect(issued).toHaveProperty('exact.digest')
    expect(issued).toHaveProperty('semantic.digest')
    expect(reconciliation.rows[0].semantic_receipts.length).toBeGreaterThan(0)
    expect(reconciliation.rows.filter(row => row.kind === 'generated')).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'generated:0001', unsupported: true, disposition: 'missing' }),
    ]))
    expect(report.attempts[0].reconciliation.rows.filter(row => row.kind === 'generated')).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'generated:0001', unsupported: true, disposition: 'missing' }),
    ]))
    await expect(access(join(fixtureDir, 'evidence/exact.json'))).rejects.toThrow()
  }, 180_000)

  it('production non-live tripwires leave every probed boundary uncalled', async () => {
    for (const boundary of liveBoundaries) {
      const sandbox = await mkdtemp(join(tmpdir(), `plan-quality-no-live-${boundary}-`))
      const output = join(sandbox, 'output')
      runFixtureFlow({
        PLAN_QUALITY_FIXTURES_DIR: fixtureDir,
        PLAN_QUALITY_OUTPUT_ROOT: output,
        PLAN_QUALITY_PROBE_LIVE_BOUNDARY: boundary,
      })
      const selections = await readFile(join(output, 'fixture-boundary-selections.jsonl'), 'utf8').then(value => value.trim().split('\n').map(JSON.parse))
      expect(selections.filter(row => row.boundary === boundary)).toEqual(expect.arrayContaining([
        expect.objectContaining({ provider: 'fixture', probe: boundary }),
      ]))
    }
  }, 900_000)
})
