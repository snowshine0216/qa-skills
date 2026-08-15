import { access, cp, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { command, config, fixtureDir, identity, invoke, invokeProductionFixture } from './campaignCliProcessSupport.mjs'
const expectSuccess = (result, text) => { expect({ status: result.status, stderr: result.stderr }).toEqual({ status: 0, stderr: '' }); expect(result.stdout).toContain(text) }

describe('campaign CLI spawned-process integration', () => {
  it('accepts every verb in spawned fixture processes and writes only fixture artifacts', async () => {
    const sandbox = await mkdtemp(join(tmpdir(), 'plan-quality-fixture-'))
    const output = join(sandbox, 'output')
    const tripwire = join(sandbox, 'live.log')
    const env = { PLAN_QUALITY_FIXTURES_DIR: fixtureDir, PLAN_QUALITY_OUTPUT_ROOT: output, PLAN_QUALITY_LIVE_TRIPWIRE_LOG: tripwire }
    const common = ['--campaign', 'golden-backtest-v1']
    const sequence = () => {
      expectSuccess(invoke(env, ['prepare', ...common]), 'INPUTS_PREPARED')
      expectSuccess(invoke(env, ['verify', ...common, '--inputs-only']), 'INPUTS_VALID')
      expectSuccess(invoke(env, command('run', 1)), 'QPO_PAUSED')
      expectSuccess(invoke(env, command('resume', 1)), 'QPO_TRIAL_COMPLETE')
      expectSuccess(invoke(env, command('evaluate', 1)), 'EVALUATION_COMPLETE')
      expectSuccess(invoke(env, ['report', ...common]), 'REPORT_READY')
    }
    sequence()
    expectSuccess(invoke(env, command('verify', 1)), 'TRIAL_VALID')
    const report = await readFile(join(output, 'reports/preliminary.md'), 'utf8')
    expect(report).toContain('**DISAGREEMENT — NEEDS HUMAN REVIEW**')
    expect(report).not.toContain(output)
    const reportJson = JSON.parse(await readFile(join(output, 'reports/preliminary.json'), 'utf8'))
    expect(reportJson.attempts).toMatchObject([{ reporting_role: 'measured', score_eligible: true, canonical_status: 'canonical' }])
    expect(reportJson.metrics).toMatchObject({
      golden_recall: 0.5,
      post_cutoff_defect_recall: 1,
      unsupported_rate: 1,
      judge_disagreement: 1,
    })
    expect(report).toMatch(/Score denominator: [1-9]\d*/)
    expect(JSON.parse(await readFile(join(output, 'trials/BCVE-6124/unified/trial-1/attempt-1/qpo/issued-receipt.json'), 'utf8')).measured_plan_generated).toBe(false)
    const boundary = (await readFile(join(output, 'trials/BCVE-6124/unified/trial-1/attempt-1/qpo/execution-boundary.jsonl'), 'utf8')).trim().split('\n').map(JSON.parse)
    expect(boundary.map(row => row.mode)).toEqual(['run', 'resume'])
    expect(boundary.every(row => row.plan_exists_before === false)).toBe(true)
    expect(boundary.every(row => row.lane.manifest_path === row.materialization.manifestPath && row.lane.manifest_digest === row.materialization.manifestDigest)).toBe(true)
    const qpoArchive = join(output, 'qpo-archives/golden-backtest-v1/BCVE-6124/unified/trial-1/attempt-1')
    await expect(access(join(qpoArchive, 'child-receipts.tar'))).resolves.toBeUndefined()
    await expect(access(join(qpoArchive, 'knowledge.diff'))).resolves.toBeUndefined()
    const semantic = JSON.parse(await readFile(join(output, 'evaluations/BCVE-6124/unified/trial-1/attempt-1/semantic-receipts.json'), 'utf8'))
    const reconciliation = JSON.parse(await readFile(join(output, 'evaluations/BCVE-6124/unified/trial-1/attempt-1/reconciliation.json'), 'utf8'))
    expect(reconciliation.rows[0].semantic_receipts[0].destination).toBe(semantic.receipts[0].destination)
    await expect(access(semantic.receipts[0].artifact.path)).resolves.toBeUndefined()
    await expect(access(join(output, 'knowledge-diffs/BCVE-6124/unified/trial-1/attempt-1.patch'))).resolves.toBeUndefined()
    await expect(access(join(output, 'workspaces/BCVE-6124/unified/trial-1/attempt-1/skills/qa-plan-orchestrator/benchmarks/plan-quality'))).rejects.toThrow()
    await expect(access(join(sandbox, 'fixture-knowledge'))).rejects.toThrow()
    await expect(access(tripwire)).rejects.toThrow()
    const firstState = await readFile(join(output, 'campaign-state.json'), 'utf8')
    const firstEvents = await readFile(join(output, 'events.jsonl'), 'utf8')
    sequence()
    await expect(readFile(join(output, 'campaign-state.json'), 'utf8')).resolves.toBe(firstState)
    await expect(readFile(join(output, 'events.jsonl'), 'utf8')).resolves.toBe(firstEvents)
  }, 270_000)

  it('fails report discovery after an issued semantic archive changes', async () => {
    const sandbox = await mkdtemp(join(tmpdir(), 'plan-quality-semantic-drift-')); const output = join(sandbox, 'output')
    const env = { PLAN_QUALITY_FIXTURES_DIR: fixtureDir, PLAN_QUALITY_OUTPUT_ROOT: output }; const common = ['--campaign', config.id]; const attempt = ['--case', 'BCVE-6124', '--lane', 'unified', '--trial', '1', '--attempt', '1']
    expectSuccess(invoke(env, ['prepare', ...common]), 'INPUTS_PREPARED')
    expectSuccess(invoke(env, ['run', ...common, ...attempt]), 'QPO_PAUSED')
    expectSuccess(invoke(env, ['resume', ...common, ...attempt]), 'QPO_TRIAL_COMPLETE')
    expectSuccess(invoke(env, ['evaluate', ...common, ...attempt]), 'EVALUATION_COMPLETE')
    const semantic = JSON.parse(await readFile(join(output, 'evaluations/BCVE-6124/unified/trial-1/attempt-1/semantic-receipts.json'), 'utf8'))
    await writeFile(semantic.receipts[0].artifact.path, '{"role":"qa-plan-comparator","verdicts":{"fixture-covered":"missing"}}\n')
    expect(invoke(env, ['report', ...common]).status).toBe(1)
  }, 270_000)

  it('uses production mode without fixture configuration and exposes the Stage 4 preparation boundary', async () => {
    const sandbox = await mkdtemp(join(tmpdir(), 'plan-quality-production-frontdoor-'))
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('PLAN_QUALITY_')))
    const result = invoke({ ...env, PLAN_QUALITY_OUTPUT_ROOT: join(sandbox, 'output') }, ['prepare', '--campaign', config.id])
    if (result.status === 0) {
      expect(result.stderr).toBe('')
      expect(result.stdout).toContain('SPAWN_MANIFEST:')
      expect(result.stdout).toContain('PREPARATION_PENDING')
    } else expect(result.stderr).toMatch(/clean QPO worktree|PRODUCTION_OUTPUT_ROOT/)
    expect(result.stdout).not.toContain('PLAN_QUALITY_FIXTURES_DIR')
  })

  it('requires the Node-issued input-lock receipt in production verification', async () => {
    const sandbox = await mkdtemp(join(tmpdir(), 'plan-quality-production-lock-receipt-')); const output = join(sandbox, 'output')
    expectSuccess(invoke({ PLAN_QUALITY_FIXTURES_DIR: fixtureDir, PLAN_QUALITY_OUTPUT_ROOT: output }, ['prepare', '--campaign', config.id]), 'INPUTS_PREPARED')
    const productionEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('PLAN_QUALITY_'))); const argv = ['verify', '--campaign', config.id, '--inputs-only']
    expect(invokeProductionFixture({ ...productionEnv, PLAN_QUALITY_OUTPUT_ROOT: output }, argv).status).toBe(1)
    const lockPath = join(await realpath(output), 'inputs.lock.json'); const digest = createHash('sha256').update(await readFile(lockPath)).digest('hex')
    await writeFile(`${lockPath}.receipt.json`, JSON.stringify({ schema_version: 1, issuer: 'plan-quality-node-lock', campaign: config.id, path: lockPath, digest, status: 'issued', no_replace: true }))
    expectSuccess(invokeProductionFixture({ ...productionEnv, PLAN_QUALITY_OUTPUT_ROOT: output }, argv), 'INPUTS_VALID')
  }, 120_000)

  it('discovers issued receipts in production report mode and rejects incomplete case verification', async () => {
    const sandbox = await mkdtemp(join(tmpdir(), 'plan-quality-production-report-'))
    const output = join(sandbox, 'output')
    const fixtureEnv = { PLAN_QUALITY_FIXTURES_DIR: fixtureDir, PLAN_QUALITY_OUTPUT_ROOT: output }
    expectSuccess(invoke(fixtureEnv, ['prepare', '--campaign', config.id]), 'INPUTS_PREPARED')
    expectSuccess(invoke(fixtureEnv, command('run', 1)), 'QPO_PAUSED')
    expectSuccess(invoke(fixtureEnv, command('resume', 1)), 'QPO_TRIAL_COMPLETE')
    expectSuccess(invoke(fixtureEnv, command('evaluate', 1)), 'EVALUATION_COMPLETE')
    const productionEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('PLAN_QUALITY_')))
    const report = invokeProductionFixture({ ...productionEnv, PLAN_QUALITY_OUTPUT_ROOT: output }, ['report', '--campaign', config.id, '--case', identity.case_id])
    expectSuccess(report, 'REPORT_READY')
    expect(JSON.parse(await readFile(join(output, 'reports/BCVE-6124/preliminary.json'), 'utf8')).metrics).toHaveProperty('golden_recall')
    expect((await readFile(join(output, 'reports/BCVE-6124/preliminary.sha256'), 'utf8')).trim()).toMatch(/^[0-9a-f]{64}$/)
    const verify = invokeProductionFixture({ ...productionEnv, PLAN_QUALITY_OUTPUT_ROOT: output }, ['verify', '--campaign', config.id, '--case', identity.case_id])
    expect(verify.status).toBe(1)
    expect(verify.stderr).toMatch(/repetition|incomplete/i)
  }, 125_000)

  it('runs production exact-only from the same attempt binding without fixture self-attestation', async () => {
    const sandbox = await mkdtemp(join(tmpdir(), 'plan-quality-production-exact-'))
    const output = join(sandbox, 'output')
    const fixtureEnv = { PLAN_QUALITY_FIXTURES_DIR: fixtureDir, PLAN_QUALITY_OUTPUT_ROOT: output }
    expectSuccess(invoke(fixtureEnv, ['prepare', '--campaign', config.id]), 'INPUTS_PREPARED')
    expectSuccess(invoke(fixtureEnv, command('run', 1)), 'QPO_PAUSED')
    expectSuccess(invoke(fixtureEnv, command('resume', 1)), 'QPO_TRIAL_COMPLETE')
    const productionEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('PLAN_QUALITY_')))
    const result = invokeProductionFixture({ ...productionEnv, PLAN_QUALITY_OUTPUT_ROOT: output }, [...command('evaluate', 1), '--exact-only'])
    expectSuccess(result, 'EXACT_VALID')
    const exactPath = join(output, 'evaluations/BCVE-6124/unified/trial-1/attempt-1/exact.json')
    expect(await readFile(exactPath, 'utf8')).not.toContain('"orchestrator_ok":true')
    const forged = JSON.stringify({ status: 'valid', identity, rows: [] }); await writeFile(exactPath, forged)
    await writeFile(`${exactPath}.sha256`, `${createHash('sha256').update(forged).digest('hex')}\n`)
    const reused = invokeProductionFixture({ ...productionEnv, PLAN_QUALITY_OUTPUT_ROOT: output }, command('evaluate', 1))
    expect(reused.status).toBe(1); expect(reused.stderr).toMatch(/changed|invalid/i)
  }, 120_000)

  it('rejects input-lock replacement after the QPO attempt was bound', async () => {
    const sandbox = await mkdtemp(join(tmpdir(), 'plan-quality-production-lock-tamper-')); const output = join(sandbox, 'output')
    const fixtureEnv = { PLAN_QUALITY_FIXTURES_DIR: fixtureDir, PLAN_QUALITY_OUTPUT_ROOT: output }
    expectSuccess(invoke(fixtureEnv, ['prepare', '--campaign', config.id]), 'INPUTS_PREPARED')
    expectSuccess(invoke(fixtureEnv, command('run', 1)), 'QPO_PAUSED'); expectSuccess(invoke(fixtureEnv, command('resume', 1)), 'QPO_TRIAL_COMPLETE')
    const lockPath = join(output, 'inputs.lock.json'); await writeFile(lockPath, `${await readFile(lockPath, 'utf8')}\n`)
    const productionEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('PLAN_QUALITY_')))
    const result = invokeProductionFixture({ ...productionEnv, PLAN_QUALITY_OUTPUT_ROOT: output }, [...command('evaluate', 1), '--exact-only'])
    expect(result.status).toBe(1); expect(result.stderr).toMatch(/source|binding|coordinate/i)
  }, 120_000)

  it('opens the production semantic boundary with four resumable judge manifests and no live call', async () => {
    const sandbox = await mkdtemp(join(tmpdir(), 'plan-quality-production-semantic-'))
    const output = join(sandbox, 'output')
    const fixtureEnv = { PLAN_QUALITY_FIXTURES_DIR: fixtureDir, PLAN_QUALITY_OUTPUT_ROOT: output }
    expectSuccess(invoke(fixtureEnv, ['prepare', '--campaign', config.id]), 'INPUTS_PREPARED')
    expectSuccess(invoke(fixtureEnv, command('run', 1)), 'QPO_PAUSED')
    expectSuccess(invoke(fixtureEnv, command('resume', 1)), 'QPO_TRIAL_COMPLETE')
    const productionEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('PLAN_QUALITY_')))
    const result = invokeProductionFixture({ ...productionEnv, PLAN_QUALITY_OUTPUT_ROOT: output }, command('evaluate', 1))
    expectSuccess(result, 'EVALUATION_PAUSED')
    expect(result.stdout).toContain('SPAWN_MANIFEST:')
  }, 120_000)

  it('fails closed when any durable fixture source is changed or removed', async () => {
    const cases = [
      { path: 'captures/jira_catalog.json', verb: 'prepare', change: 'tampered input' },
      { path: 'knowledge/BCVE-6124/knowledge.md', verb: 'run', change: 'tampered knowledge' },
      { path: 'qpo/trial-1/child-receipts.tar', verb: 'run', remove: true },
      { path: 'semantic/generated-vs-golden/run-1/result.json', verb: 'evaluate', change: '{"role":"qa-plan-comparator","verdicts":{}}' },
    ]
    for (const testCase of cases) {
      const sandbox = await mkdtemp(join(tmpdir(), 'plan-quality-tamper-'))
      const fixtures = join(sandbox, 'fixtures')
      const output = join(sandbox, 'output')
      await cp(fixtureDir, fixtures, { recursive: true })
      if (testCase.remove) await rm(join(fixtures, testCase.path))
      else await writeFile(join(fixtures, testCase.path), testCase.change)
      const env = { PLAN_QUALITY_FIXTURES_DIR: fixtures, PLAN_QUALITY_OUTPUT_ROOT: output }
      if (testCase.verb !== 'prepare') expectSuccess(invoke(env, ['prepare', '--campaign', config.id]), 'INPUTS_PREPARED')
      if (testCase.verb === 'evaluate') {
        expectSuccess(invoke(env, command('run', 1)), 'QPO_PAUSED')
        expectSuccess(invoke(env, command('resume', 1)), 'QPO_TRIAL_COMPLETE')
      }
      if (testCase.verb === 'run' && testCase.path.includes('knowledge/')) expectSuccess(invoke(env, command('run', 1)), 'QPO_PAUSED')
      const argv = testCase.verb === 'prepare' ? ['prepare', '--campaign', config.id]
        : testCase.verb === 'run' && testCase.path.includes('knowledge/') ? command('resume', 1)
          : command(testCase.verb, 1)
      const result = invoke(env, argv)
      expect(result.status).toBe(1)
      expect(result.stderr).toMatch(/fixture.*(?:digest|missing)/i)
    }
  }, 405_000)

  it('keeps every live boundary behind a fixture no-call tripwire', async () => {
    for (const boundary of ['jira', 'github', 'confluence', 'figma', 'research', 'qpo', 'semantic']) {
      const output = await mkdtemp(join(tmpdir(), 'plan-quality-tripwire-'))
      const marker = join(dirname(output), `${output.split('/').at(-1)}-${boundary}.log`)
      const result = invoke({ PLAN_QUALITY_FIXTURES_DIR: fixtureDir, PLAN_QUALITY_OUTPUT_ROOT: output, PLAN_QUALITY_LIVE_TRIPWIRE_LOG: marker, PLAN_QUALITY_PROBE_LIVE_BOUNDARY: boundary }, ['prepare', '--campaign', config.id])
      expect(result.status).toBe(0)
      expect(result.stderr).toBe('')
      await expect(access(marker)).rejects.toThrow()
    }
  }, 150_000)

  it('refuses to reset an unmarked nonempty output root', async () => {
    const output = await mkdtemp(join(tmpdir(), 'plan-quality-unsafe-'))
    const sentinel = join(output, 'user-owned.txt')
    await writeFile(sentinel, 'preserve me')
    const result = invoke({ PLAN_QUALITY_FIXTURES_DIR: fixtureDir, PLAN_QUALITY_OUTPUT_ROOT: output }, ['prepare', '--campaign', config.id])
    expect(result.status).toBe(1)
    expect(result.stderr).toMatch(/dedicated fixture output/i)
    await expect(readFile(sentinel, 'utf8')).resolves.toBe('preserve me')
  })
})
