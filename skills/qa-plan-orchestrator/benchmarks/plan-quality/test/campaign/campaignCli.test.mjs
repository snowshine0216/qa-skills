import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { access, cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { createCampaignCli } from '../../lib/campaign/campaignCli.mjs'
import { captureRoleFor } from '../../../../scripts/lib/frozenEvidence/campaignCapture.mjs'

const fixturePath = fileURLToPath(new URL('../fixtures/campaign/golden-backtest-v1.json', import.meta.url))
const fixtureDir = dirname(fixturePath)
const repoRoot = fileURLToPath(new URL('../../../../../../', import.meta.url))
const executable = 'skills/qa-plan-orchestrator/benchmarks/plan-quality/run-campaign.mjs'
const identity = { case_id: 'BCVE-6124', lane: 'unified', trial: 1, attempt: 1 }
const config = { id: 'golden-backtest-v1', cases: ['BCVE-6124'], lanes: ['unified'], laneTrialCount: () => 1 }
const args = command => [command, '--campaign', config.id, '--case', identity.case_id, '--lane', identity.lane, '--trial', '1', '--attempt', '1']
const parse = argv => ({ command: argv[0], campaign: config.id, identity: argv[0] === 'report' ? undefined : identity, inputsOnly: argv.includes('--inputs-only'), parentReceiptPath: '/fixtures/parent-receipt.json' })
const invoke = (env, argv) => spawnSync(process.execPath, [executable, ...argv], { cwd: repoRoot, env: { ...process.env, ...env }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
const command = (verb, trial) => [verb, '--campaign', config.id, '--case', identity.case_id, '--lane', identity.lane, '--trial', String(trial), '--attempt', '1']
const expectSuccess = (result, text) => {
  expect({ status: result.status, stderr: result.stderr }).toEqual({ status: 0, stderr: '' })
  expect(result.stdout).toContain(text)
}

const runtime = () => {
  const calls = []
  const events = []
  const eventStore = { append: async event => { events.push(event); return { attempts: {} } }, replay: async () => ({ attempts: { 'BCVE-6124/unified/1/1': { stage: 'qpo_completed', terminal: false, binding_digest: 'a'.repeat(64) } } }) }
  const lease = { acquire: async () => calls.push('lease.acquire'), release: async () => calls.push('lease.release') }
  const services = {
    prepare: async ({ mode }) => { calls.push(`prepare:${mode}`); return { lock: 'trusted-lock' } },
    verifyInputs: async () => { calls.push('verify'); return { ok: true, receipt: 'trusted-inputs' } },
    runQpo: async ({ resume }) => { calls.push(resume ? 'resume' : 'run'); return { receipt: 'issued-qpo' } },
    resumeQpo: async ({ resumeIdentity }) => { calls.push(`resume:${resumeIdentity.attempt}`); return { receipt: 'issued-resume' } },
    bindQpo: async () => { calls.push('bind'); return { ok: true, binding_digest: 'a'.repeat(64), receipt: 'trusted-binding' } },
    verifyTrial: async () => ({ ok: true, receipt: 'trusted-trial' }),
    openEvaluation: async ({ binding_digest }) => ({ binding_digest, evaluatorPath: '/evaluator', answerSetPath: '/answers' }),
    exactEvaluate: async () => { calls.push('exact'); return { status: 'valid', identity, checks: [], rows: [], issued_receipt: { path: '/exact.json', digest: 'b'.repeat(64), issued: true } } },
    semanticEvaluate: async () => { calls.push('semantic'); return { archives: [] } },
    reconcile: async () => { calls.push('reconcile'); return { status: 'valid', rows: [], denominators: { eligible: 0, covered: 0, missing: 0 } } },
    report: async () => { calls.push('report'); return { markdown: '# fixture report' } },
  }
  return { calls, events, services, eventStore, leaseFor: () => lease }
}

describe('campaign CLI fixture integration', () => {
  it('validates the bare A3 run coordinates before requiring fixture runtime state', () => {
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('PLAN_QUALITY_')))
    const result = spawnSync(process.execPath, [executable, 'run', '--campaign', 'golden-backtest-v1'], { cwd: repoRoot, env, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(result.status).toBe(1)
    expect(result.stderr).toContain('--case')
    expect(result.stderr).toContain('--lane')
    expect(result.stderr).toContain('--trial')
    expect(result.stderr).not.toContain('PLAN_QUALITY_FIXTURES_DIR')
  })

  it('rejects an unsafe campaign path before reading a tracked campaign', () => {
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('PLAN_QUALITY_')))
    const result = spawnSync(process.execPath, [executable, 'run', '--campaign', '../escape', '--case', 'BCFR-4963', '--lane', 'unified', '--trial', '1', '--attempt', '1'], { cwd: repoRoot, env, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('unsupported campaign id')
  })

  it('runs all six commands against fixture-only trusted boundaries without a live adapter or measured plan', async () => {
    const dependencies = runtime()
    const cli = createCampaignCli({ readConfig: async () => config, parseArgs: parse, mode: 'fixture', ...dependencies })
    await expect(cli.execute(['prepare', '--campaign', config.id])).resolves.toMatchObject({ status: 'INPUTS_PREPARED' })
    await expect(cli.execute(['verify', '--campaign', config.id, '--inputs-only'])).resolves.toMatchObject({ status: 'INPUTS_VALID' })
    await expect(cli.execute(args('run'))).resolves.toMatchObject({ status: 'QPO_TRIAL_COMPLETE' })
    dependencies.eventStore.replay = async () => ({ attempts: { 'BCVE-6124/unified/1/1': { stage: 'qpo_paused', terminal: false } } })
    await expect(cli.execute(args('resume'))).resolves.toMatchObject({ status: 'QPO_TRIAL_COMPLETE' })
    dependencies.eventStore.replay = async () => ({ attempts: { 'BCVE-6124/unified/1/1': { stage: 'qpo_completed', terminal: false, binding_digest: 'a'.repeat(64) } } })
    await expect(cli.execute(args('evaluate'))).resolves.toMatchObject({ status: 'EVALUATION_COMPLETE' })
    await expect(cli.execute(['report', '--campaign', config.id])).resolves.toMatchObject({ status: 'REPORT_READY' })
    expect(dependencies.calls).toEqual(expect.arrayContaining(['prepare:fixture', 'verify', 'run', 'resume:1', 'bind', 'exact', 'semantic', 'reconcile', 'report']))
    expect(dependencies.events.every(event => event.identity === undefined || event.identity.attempt === 1)).toBe(true)
  })

  it('returns only durable capture relay manifests while production preparation is pending', async () => {
    const dependencies = runtime()
    dependencies.services.prepare = async () => ({ pending: true, spawn_manifests: ['/campaign/preparation/capture-manifest.json'] })
    const cli = createCampaignCli({ readConfig: async () => config, parseArgs: parse, mode: 'live', ...dependencies })
    await expect(cli.execute(['prepare', '--campaign', config.id])).resolves.toMatchObject({
      status: 'PREPARATION_PENDING',
      relay_claims: [{ state: 'claimed', manifest_path: '/campaign/preparation/capture-manifest.json' }],
    })
    expect(dependencies.calls).toEqual([])
  })

  it('forwards case preparation request and authorization paths without creating a trial identity', async () => {
    const dependencies = runtime()
    let received
    dependencies.services.prepare = async value => { received = value; return { pending: true, spawn_manifests: ['/campaign/preparation/cases/BCVE-6124/capture-manifest.json'] } }
    const parseCasePrepare = () => ({ command: 'prepare', campaign: config.id, caseId: 'BCVE-6124', captureRequestPath: '/requests/BCVE-6124.json', captureAuthorizationPath: '/authorizations/BCVE-6124.json' })
    const cli = createCampaignCli({ readConfig: async () => config, parseArgs: parseCasePrepare, mode: 'live', ...dependencies })
    await expect(cli.execute(['prepare'])).resolves.toMatchObject({ status: 'PREPARATION_PENDING' })
    expect(received).toMatchObject({ mode: 'live', campaign: config.id, caseId: 'BCVE-6124', captureRequestPath: '/requests/BCVE-6124.json', captureAuthorizationPath: '/authorizations/BCVE-6124.json' })
    expect(received).not.toHaveProperty('identity')
  })

  it('uses an attempt-qualified lease and events, and evaluates exact evidence before semantic evidence', async () => {
    const dependencies = runtime()
    dependencies.eventStore.replay = async () => ({ attempts: { 'BCVE-6124/unified/1/1': { stage: 'qpo_completed', terminal: false, binding_digest: 'a'.repeat(64) } } })
    dependencies.services.openEvaluation = async () => { dependencies.calls.push('firewall'); return { binding_digest: 'a'.repeat(64), evaluatorPath: '/evaluator', answerSetPath: '/answers' } }
    const cli = createCampaignCli({ readConfig: async () => config, parseArgs: parse, mode: 'fixture', ...dependencies })
    await cli.execute(args('evaluate'))
    expect(dependencies.calls).toEqual(['firewall', 'lease.acquire', 'exact', 'semantic', 'reconcile', 'lease.release'])
    expect(dependencies.events.map(event => event.type)).toEqual(['evaluation_started', 'exact_issued', 'evaluation_terminal'])
    expect(dependencies.events.every(event => event.identity?.attempt === 1)).toBe(true)
  })

  it('blocks evaluation of an unrun attempt before the firewall or evaluator can run', async () => {
    const dependencies = runtime()
    dependencies.eventStore.replay = async () => ({ attempts: {} })
    dependencies.services.openEvaluation = async () => { throw new Error('must not open answer keys') }
    const cli = createCampaignCli({ readConfig: async () => config, parseArgs: parse, mode: 'fixture', ...dependencies })
    await expect(cli.execute(args('evaluate'))).rejects.toThrow(/qpo.*completed|binding/i)
    expect(dependencies.calls).not.toContain('exact')
  })

  it('permits run then evaluate on the same attempt while exact-only skips judges', async () => {
    const dependencies = runtime()
    let projection = { attempts: {} }
    dependencies.eventStore.append = async event => {
      dependencies.events.push(event)
      if (event.type === 'qpo_completed') projection = { attempts: { 'BCVE-6124/unified/1/1': { stage: 'qpo_completed', terminal: false, binding_digest: event.binding_digest } } }
      return projection
    }
    dependencies.eventStore.replay = async () => projection
    dependencies.services.openEvaluation = async () => ({ binding_digest: 'a'.repeat(64), evaluatorPath: '/evaluator', answerSetPath: '/answers' })
    const parsed = argv => ({ command: argv[0], campaign: config.id, identity, exactOnly: argv.includes('--exact-only'), inputsOnly: false })
    const cli = createCampaignCli({ readConfig: async () => config, parseArgs: parsed, mode: 'fixture', ...dependencies })
    await cli.execute(args('run'))
    await expect(cli.execute([...args('evaluate'), '--exact-only'])).resolves.toMatchObject({ status: 'EXACT_VALID' })
    expect(dependencies.calls).not.toContain('semantic')
  })

  it('releases the lease when a repeated run is rejected before QPO starts', async () => {
    const dependencies = runtime()
    dependencies.eventStore.append = async event => { if (event.type === 'attempt_started') throw new Error('attempt already exists') }
    const cli = createCampaignCli({ readConfig: async () => config, parseArgs: parse, mode: 'fixture', ...dependencies })
    await expect(cli.execute(args('run'))).rejects.toThrow('already exists')
    expect(dependencies.calls).toEqual(['lease.acquire', 'lease.release'])
  })

  it('abandons a pre-start lease after preparation fails so the same live process can retry', async () => {
    const dependencies = runtime(); let attempts = 0
    dependencies.services.prepareQpoAttempt = async () => { attempts += 1; if (attempts === 1) throw new Error('preparation failed') }
    dependencies.services.resolveQpoRunId = async () => '/output/trials/BCVE-6124/unified/trial-1/attempt-1/qpo'
    dependencies.leaseFor = () => ({ acquire: async () => dependencies.calls.push('lease.acquire'), release: async () => dependencies.calls.push('lease.release'), abort: async () => dependencies.calls.push('lease.abort') })
    const cli = createCampaignCli({ readConfig: async () => config, parseArgs: parse, mode: 'live', ...dependencies })

    await expect(cli.execute(args('run'))).rejects.toThrow('preparation failed')
    await expect(cli.execute(args('run'))).resolves.toMatchObject({ status: 'QPO_TRIAL_COMPLETE' })
    expect(dependencies.calls).toEqual(['lease.acquire', 'lease.abort', 'lease.acquire', 'run', 'bind', 'lease.release'])
  })

  it('records the canonical same-attempt QPO run when a live QPO boundary throws after startup', async () => {
    const dependencies = runtime()
    dependencies.services.prepareQpoAttempt = async () => {}
    dependencies.services.resolveQpoRunId = async () => '/output/trials/BCVE-6124/unified/trial-1/attempt-1/qpo'
    dependencies.services.runQpo = async () => { throw new Error('HALT_DESIGN_LINK_UNCONFIRMED') }
    const cli = createCampaignCli({ readConfig: async () => config, parseArgs: parse, mode: 'live', ...dependencies })

    await expect(cli.execute(args('run'))).rejects.toThrow('HALT_DESIGN_LINK_UNCONFIRMED')
    expect(dependencies.events.at(-1)).toMatchObject({
      type: 'qpo_paused',
      identity,
      qpo_run_id: '/output/trials/BCVE-6124/unified/trial-1/attempt-1/qpo',
    })
  })

  it('does not enter semantic evaluation when exact evidence is invalid', async () => {
    const dependencies = runtime()
    dependencies.services.exactEvaluate = async () => ({ status: 'invalid', identity, checks: [], rows: [], issued_receipt: { digest: 'b'.repeat(64) } })
    const cli = createCampaignCli({ readConfig: async () => config, parseArgs: parse, mode: 'fixture', ...dependencies })
    await expect(cli.execute(args('evaluate'))).resolves.toMatchObject({ status: 'EXACT_INVALID' })
    expect(dependencies.calls).not.toContain('semantic')
    expect(dependencies.events.map(event => event.type)).toEqual(['evaluation_started', 'evaluation_terminal'])
    expect(dependencies.events.at(-1)).toMatchObject({ exact_digest: 'b'.repeat(64) })
  })

  it('records an exact-reader exception as retryable instead of freezing the attempt', async () => {
    const dependencies = runtime()
    dependencies.services.exactEvaluate = async () => { throw new Error('EXACT_ATTEMPT: source mismatch') }
    const cli = createCampaignCli({ readConfig: async () => config, parseArgs: parse, mode: 'fixture', ...dependencies })

    await expect(cli.execute(args('evaluate'))).rejects.toThrow('EXACT_ATTEMPT: source mismatch')
    expect(dependencies.events.map(event => event.type)).toEqual(['evaluation_started', 'evaluation_failed'])
  })

  it('freezes an exact-reader exception after a valid exact receipt was already bound', async () => {
    const dependencies = runtime()
    dependencies.eventStore.replay = async () => ({ attempts: { 'BCVE-6124/unified/1/1': {
      stage: 'qpo_completed', terminal: false, binding_digest: 'a'.repeat(64),
      exact_digest: 'b'.repeat(64), exact: 'valid',
    } } })
    dependencies.services.openEvaluation = async () => ({
      binding_digest: 'a'.repeat(64), evaluatorPath: '/evaluator', answerSetPath: '/answers',
    })
    dependencies.services.exactEvaluate = async () => { throw new Error('EXACT_ATTEMPT: existing exact receipt changed') }
    const cli = createCampaignCli({ readConfig: async () => config, parseArgs: parse, mode: 'fixture', ...dependencies })

    await expect(cli.execute(args('evaluate'))).rejects.toThrow('existing exact receipt changed')
    expect(dependencies.events.map(event => event.type)).toEqual(['evaluation_started', 'evaluation_terminal'])
    expect(dependencies.events.at(-1)).toMatchObject({ terminal: 'invalid', exact_digest: 'b'.repeat(64) })
  })

  it('keeps a semantic judge manifest nonterminal and resumable on the same attempt', async () => {
    const dependencies = runtime()
    dependencies.services.semanticEvaluate = async () => ({ pending: true, spawn_manifests: ['/attempt/semantic.json'] })
    const cli = createCampaignCli({ readConfig: async () => config, parseArgs: parse, mode: 'live', ...dependencies })
    await expect(cli.execute(args('evaluate'))).resolves.toMatchObject({ status: 'EVALUATION_PAUSED' })
    expect(dependencies.calls).not.toContain('reconcile')
    expect(dependencies.events.map(event => event.type)).toEqual(['evaluation_started', 'exact_issued', 'evaluation_paused'])
  })

  it('resumes only a persisted nonterminal exact attempt without a second start event', async () => {
    const dependencies = runtime()
    dependencies.eventStore.replay = async () => ({ attempts: { 'BCVE-6124/unified/1/1': { stage: 'qpo_paused', terminal: false } } })
    const cli = createCampaignCli({ readConfig: async () => config, parseArgs: parse, mode: 'fixture', ...dependencies })
    await cli.execute(args('resume'))
    expect(dependencies.calls).toContain('resume:1')
    expect(dependencies.events.map(event => event.type)).toEqual(['qpo_resume_authorized', 'qpo_bound', 'qpo_completed'])
  })

  it('returns the existing terminal result when the exact public resume is replayed', async () => {
    const dependencies = runtime()
    dependencies.services.verifyBinding = async ({ bindingDigest }) => {
      dependencies.calls.push(`verify-binding:${bindingDigest}`)
      return { ok: true }
    }
    dependencies.eventStore.replay = async () => ({ attempts: { 'BCVE-6124/unified/1/1': {
      stage: 'qpo_completed', terminal: false, binding_digest: 'a'.repeat(64),
    } } })
    const cli = createCampaignCli({ readConfig: async () => config, parseArgs: parse, mode: 'live', ...dependencies })

    await expect(cli.execute(args('resume'))).resolves.toMatchObject({
      status: 'QPO_TRIAL_COMPLETE',
      binding: { binding_digest: 'a'.repeat(64) },
    })
    expect(dependencies.calls).toEqual([
      'lease.acquire', `verify-binding:${'a'.repeat(64)}`, 'lease.release',
    ])
    expect(dependencies.events).toEqual([])
  })

  it('fails a completed public resume when its durable binding no longer verifies', async () => {
    const dependencies = runtime()
    dependencies.eventStore.replay = async () => ({ attempts: { 'BCVE-6124/unified/1/1': {
      stage: 'qpo_completed', terminal: false, binding_digest: 'a'.repeat(64),
    } } })
    dependencies.services.verifyBinding = async () => ({ ok: false })
    const cli = createCampaignCli({ readConfig: async () => config, parseArgs: parse, mode: 'live', ...dependencies })

    await expect(cli.execute(args('resume'))).rejects.toThrow(/binding/i)
    expect(dependencies.calls).toEqual(['lease.acquire', 'lease.release'])
    expect(dependencies.events).toEqual([])
  })

  it('forwards an explicit execution-gate assignment source to the QPO resume boundary', async () => {
    const dependencies = runtime()
    let received
    dependencies.eventStore.replay = async () => ({ attempts: { 'BCVE-6124/unified/1/1': { stage: 'qpo_paused', terminal: false } } })
    dependencies.services.resumeQpo = async value => { received = value; return { receipt: 'issued-resume' } }
    const parseResume = () => ({
      command: 'resume', campaign: config.id, identity, inputsOnly: false,
      parentReceiptPath: '/fixtures/parent-receipt.json', executionGateAssignmentsPath: '/approved/gates.json',
    })
    const cli = createCampaignCli({ readConfig: async () => config, parseArgs: parseResume, mode: 'fixture', ...dependencies })

    await expect(cli.execute(args('resume'))).resolves.toMatchObject({ status: 'QPO_TRIAL_COMPLETE' })
    expect(received).toMatchObject({ executionGateAssignmentsPath: '/approved/gates.json' })
  })

  it('resumes an already-authorized spawn-manifest relay without requesting another operator decision', async () => {
    const dependencies = runtime()
    dependencies.eventStore.replay = async () => ({ attempts: { 'BCVE-6124/unified/1/1': {
      stage: 'qpo_paused', terminal: false, pause_reason: 'spawn_manifest', receipt_digest: 'b'.repeat(64),
      authorization_halted_event_id: 'halt', qpo_run_id: '/output/trials/BCVE-6124/unified/trial-1/attempt-1/qpo',
    } } })
    dependencies.services.readResumeAuthorization = async () => { throw new Error('must not request another operator decision') }
    const cli = createCampaignCli({ readConfig: async () => config, parseArgs: parse, mode: 'live', ...dependencies })

    await expect(cli.execute(args('resume'))).resolves.toMatchObject({ status: 'QPO_TRIAL_COMPLETE' })
    expect(dependencies.events.map(event => event.type)).toEqual(['qpo_bound', 'qpo_completed'])
  })

  it('does not append a second pause when resume authorization fails before QPO is invoked', async () => {
    const dependencies = runtime()
    dependencies.eventStore.replay = async () => ({ attempts: { 'BCVE-6124/unified/1/1': {
      stage: 'qpo_paused', terminal: false, lastEventId: 'halt', qpo_run_id: '/output/trials/BCVE-6124/unified/trial-1/attempt-1/qpo',
    } } })
    dependencies.services.readResumeAuthorization = async () => { throw new Error('authorization missing') }
    const cli = createCampaignCli({ readConfig: async () => config, parseArgs: parse, mode: 'live', ...dependencies })

    await expect(cli.execute(args('resume'))).rejects.toThrow('authorization missing')
    expect(dependencies.events).toEqual([])
  })

  it('opens evaluation when modelPolicy.generator is dynamic-template-v5 and the journal is generator_completed', async () => {
    const dependencies = runtime()
    const v5 = { ...config, modelPolicy: { generator: 'dynamic-template-v5' } }
    dependencies.eventStore.replay = async () => ({ attempts: { 'BCVE-6124/unified/1/1': { stage: 'generator_completed', terminal: false, binding_digest: 'a'.repeat(64) } } })
    dependencies.services.openEvaluation = async () => { dependencies.calls.push('firewall'); return { binding_digest: 'a'.repeat(64), evaluatorPath: '/evaluator', answerSetPath: '/answers' } }
    const cli = createCampaignCli({ readConfig: async () => v5, parseArgs: parse, mode: 'fixture', ...dependencies })
    await expect(cli.execute(args('evaluate'))).resolves.toMatchObject({ status: 'EVALUATION_COMPLETE' })
    expect(dependencies.calls).toEqual(expect.arrayContaining(['firewall', 'exact']))
  })

  it('fail-closes a v5-generator campaign that only has qpo_completed before the firewall', async () => {
    const dependencies = runtime()
    const v5 = { ...config, modelPolicy: { generator: 'dynamic-template-v5' } }
    dependencies.eventStore.replay = async () => ({ attempts: { 'BCVE-6124/unified/1/1': { stage: 'qpo_completed', terminal: false, binding_digest: 'a'.repeat(64) } } })
    dependencies.services.openEvaluation = async () => { throw new Error('must not open answer keys') }
    const cli = createCampaignCli({ readConfig: async () => v5, parseArgs: parse, mode: 'fixture', ...dependencies })
    await expect(cli.execute(args('evaluate'))).rejects.toThrow(/generator completed binding/i)
    expect(dependencies.calls).not.toContain('exact')
  })

  it('fail-closes Current QPO evaluate when the journal only has generator_completed', async () => {
    const dependencies = runtime()
    dependencies.eventStore.replay = async () => ({ attempts: { 'BCVE-6124/unified/1/1': { stage: 'generator_completed', terminal: false, binding_digest: 'a'.repeat(64) } } })
    dependencies.services.openEvaluation = async () => { throw new Error('must not open answer keys') }
    const cli = createCampaignCli({ readConfig: async () => config, parseArgs: parse, mode: 'fixture', ...dependencies })
    await expect(cli.execute(args('evaluate'))).rejects.toThrow(/qpo.*completed|binding/i)
    expect(dependencies.calls).not.toContain('exact')
  })

})
