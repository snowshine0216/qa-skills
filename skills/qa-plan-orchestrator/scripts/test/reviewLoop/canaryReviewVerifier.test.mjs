import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const scripts = join(fileURLToPath(new URL('../../../benchmarks/plan-quality/scripts/', import.meta.url)))
const migrationCli = join(scripts, 'verify-canary-review-migration.mjs')
const canaryCli = join(scripts, 'verify-canary-only.mjs')
const digest = value => createHash('sha256').update(value).digest('hex')
const identityFor = (attempt = 1) => ['--campaign', 'fixture-campaign', '--case', 'BCVE-6124', '--lane', 'unified', '--trial', '1', '--attempt', String(attempt)]
const identityArgs = identityFor(1)
const replacementCanary = { case_id: 'BCVE-6124', lane: 'unified', trial: 1, attempt: 3 }
const historicalCanary = { case_id: 'BCVE-6124', lane: 'unified', trial: 1, attempt: 1 }
const config = { campaign_id: 'fixture-campaign', output_root: 'output/plan-quality/fixture-campaign', cases: ['BCVE-6124'], lanes: { unified: { trials_required: 1, design_evidence: 'retrospective' } }, canaries: [{ case_id: 'BCVE-6124', lane: 'unified', trial: 1, attempt: 1 }], answer_sets: {}, model_policy: {}, stop_gates: [] }

const writeJson = (path, value) => writeFile(path, `${JSON.stringify(value)}\n`)
const run = (script, root, args = []) => spawnSync(process.execPath, [script, ...identityArgs, ...args], {
  env: { ...process.env, NODE_ENV: 'test', PLAN_QUALITY_VERIFIER_TEST_ROOT: root, PLAN_QUALITY_VERIFIER_TEST_CONFIG: join(root, 'campaign.json') }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
})
const runExact = (script, root, args, env = {}) => spawnSync(process.execPath, [script, ...args], {
  env: { ...process.env, NODE_ENV: 'test', PLAN_QUALITY_VERIFIER_TEST_ROOT: root, PLAN_QUALITY_VERIFIER_TEST_CONFIG: join(root, 'campaign.json'), ...env }, encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
})

async function fixture({ terminal = true, secondAttempt = false, phase5aAttempts = 5, refactorStage = 'phase5b', refactorAgent = 'qa-refactor', postBackedge = false, omitTracePrefix = false, canaries, historical_canaries, extraAttempts = [] } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'canary-verifier-'))
  const qpo = join(root, 'output', 'plan-quality', 'fixture-campaign', 'trials', 'BCVE-6124', 'unified', 'trial-1', 'attempt-1', 'qpo')
  await mkdir(join(qpo, 'context'), { recursive: true })
  await mkdir(join(qpo, 'logs'), { recursive: true })
  await writeFile(join(qpo, 'logs', 'phase5a-r6.log'), 'guardrail refused reviewer round 6\n')
  await writeJson(join(root, 'campaign.json'), {
    ...config,
    ...(canaries !== undefined ? { canaries } : {}),
    ...(historical_canaries !== undefined ? { historical_canaries } : {}),
  })
  const phase5bSources = postBackedge
    ? [
        ['phase5b_input_draft', 'drafts/qa_plan_phase5a_r5.md', 1, 'phase 5a draft'],
        ['phase5b_audit', 'context/checkpoint_audit_BCVE-6124.md', 1, 'checkpoint findings'],
        ['phase5b_delta', 'context/checkpoint_delta_BCVE-6124.md', 1, '- return phase5a'],
        ['phase5b_review_output', 'phase5b_review_output_r1.md', 1, '- return phase5a'],
        ['phase5b_dispatch_receipt', 'phase5b_review_output_r1.md.dispatch-receipt.json', 1, '{}'],
      ]
    : [
        ['phase5b_draft', 'drafts/qa_plan_phase5b_r1.md', 1, 'phase 5b draft'],
        ['phase5b_audit', 'context/checkpoint_audit_BCVE-6124.md', 1, 'checkpoint findings'],
        ['phase5b_delta', 'context/checkpoint_delta_BCVE-6124.md', 1, '- return phase5a'],
      ]
  const sources = await Promise.all([
    ['phase5a_draft', 'drafts/qa_plan_phase5a_r5.md', 5, 'phase 5a draft'],
    ['phase5a_delta', 'context/review_delta_BCVE-6124.md', 5, '- accept'],
    ...phase5bSources,
  ].map(async ([role, relative_path, round, content]) => {
    const path = join(qpo, relative_path); await mkdir(join(path, '..'), { recursive: true }); await writeFile(path, content)
    return { role, relative_path, round, sha256: digest(content) }
  }))
  const legacyTrace = postBackedge ? [
    { kind: 'stage', stage: 'phase5a', attempt: 5, lifecycle: 'close' },
    { kind: 'stage', stage: 'phase5b', attempt: 1, lifecycle: 'open' },
    { kind: 'stage', stage: 'phase5a', attempt: 6, lifecycle: 'fail', error: 'Phase phase5a exceeded max attempts (5).' },
  ] : []
  const tracePrefix = legacyTrace.length ? `${legacyTrace.map(JSON.stringify).join('\n')}\n` : ''
  const receipt = { schema_version: 1, migration_id: 'legacy-phase5b-backedge-v1', feature_id: 'BCVE-6124', run_key: 'fixture-run', phase5a_round: 5, phase5b_round: 1, preserved_counters: { phase5a_round: 5, phase5a_attempts: 5, phase5b_round: postBackedge ? 0 : 1, phase5b_attempts: 1 }, sources, ...(postBackedge && !omitTracePrefix ? { trace_prefix: { relative_path: 'trace.jsonl', byte_length: Buffer.byteLength(tracePrefix), sha256: digest(tracePrefix) } } : {}), target_transition: { action: 'revalidate_current', currentPhase: 'phase5a', nextPhase: 'phase5a', reasonCode: 'legacy_review_backedge_migrated' } }
  const receiptText = `${JSON.stringify(receipt)}\n`; await writeFile(join(qpo, 'context', 'legacy_review_backedge_migration_v1.json'), receiptText)
  await writeJson(join(qpo, 'task.json'), { feature_id: 'BCVE-6124', phase5a_round: 5, phase5a_attempts: phase5aAttempts, phase5b_round: postBackedge ? 4 : 1, overall_status: terminal ? 'completed' : 'running', legacy_review_backedge_migration: { schema_version: 1, status: terminal ? 'boundary_revalidated' : 'normalized', receipt_path: 'context/legacy_review_backedge_migration_v1.json', receipt_sha256: digest(receiptText) } })
  const trace = [...legacyTrace, { name: 'legacy_review_backedge_migrated', stage: 'phase5a', status: 'ok' }, { kind: 'llm', stage: refactorStage, agent_name: refactorAgent, agent_id: 'refactor', lifecycle: 'completed', output_path: join(qpo, `${refactorStage}_refactor_output_r1.md`) }, ...(terminal ? [{ name: 'phase6_completed', stage: 'phase6', status: 'ok' }] : [])]
  await writeFile(join(qpo, 'trace.jsonl'), `${trace.map(JSON.stringify).join('\n')}\n`)
  const createdAttempts = [...new Set([...(secondAttempt ? [2] : []), ...extraAttempts])]
  await Promise.all(createdAttempts.map(attempt => mkdir(join(root, 'output', 'plan-quality', 'fixture-campaign', 'trials', 'BCVE-6124', 'unified', 'trial-1', `attempt-${attempt}`), { recursive: true })))
  return root
}

describe('plan-quality Stage 1 verifier CLIs', () => {
  it('accepts exactly the bound terminal migration through its public flags', async () => {
    const root = await fixture()
    const result = run(migrationCli, root); expect(result.status, result.stderr).toBe(0)
    expect(run(canaryCli, root).stdout).toContain('CANARY_ONLY_VALID')
  }, 45000)

  it('accepts the retained post-backedge receipt after Phase 5b advances', async () => {
    const root = await fixture({ postBackedge: true })
    const result = run(migrationCli, root)
    expect(result.status, result.stderr).toBe(0)
  }, 45000)

  it('rejects a retained-shaped post-backedge receipt that has no trace_prefix', async () => {
    const root = await fixture({ postBackedge: true, omitTracePrefix: true })
    const result = run(migrationCli, root)
    expect(result.status).toBe(1)
    expect(result.stderr).toMatch(/post-backedge migration trace prefix binding is invalid/)
  }, 45000)

  it('fails closed for changed migration sources, duplicate events, and replacement attempts', async () => {
    const root = await fixture({ secondAttempt: true })
    const qpo = join(root, 'output', 'plan-quality', 'fixture-campaign', 'trials', 'BCVE-6124', 'unified', 'trial-1', 'attempt-1', 'qpo')
    await writeFile(join(qpo, 'drafts', 'qa_plan_phase5a_r5.md'), 'changed')
    expect(run(migrationCli, root).status).toBe(1)
    expect(run(canaryCli, root).status).toBe(1)
  }, 45000)

  it('requires --pre-terminal before accepting a nonterminal migration fixture', async () => {
    const root = await fixture({ terminal: false })
    expect(run(migrationCli, root).status).toBe(1)
    const result = run(migrationCli, root, ['--pre-terminal']); expect(result.status, result.stderr).toBe(0)
  }, 45000)

  it('rejects campaign traversal before attempting to read configuration', async () => {
    const root = await fixture()
    const args = ['--campaign', '../../outside', '--case', 'BCVE-6124', '--lane', 'unified', '--trial', '1', '--attempt', '1']
    const result = runExact(canaryCli, root, args, { PLAN_QUALITY_VERIFIER_TEST_CONFIG: join(root, 'missing.json') })
    expect(result.status).toBe(1)
    expect(result.stderr).toMatch(/unsupported campaign id/i)
    expect(result.stderr).not.toMatch(/ENOENT|missing\.json/i)
  })

  it('rejects a Phase 5a round-6 draft while retaining the historical guardrail log', async () => {
    const root = await fixture()
    const qpo = join(root, 'output', 'plan-quality', 'fixture-campaign', 'trials', 'BCVE-6124', 'unified', 'trial-1', 'attempt-1', 'qpo')
    await writeFile(join(qpo, 'drafts', 'qa_plan_phase5a_r6.md'), 'forbidden reviewer draft')
    expect(run(migrationCli, root).status).toBe(1)
  })

  it('rejects an increased Phase5a attempt counter and a Phase5a-only refactor trace', async () => {
    const changedAttempts = await fixture({ phase5aAttempts: 6 })
    const wrongRefactor = await fixture({ refactorStage: 'phase5a' })
    expect(run(migrationCli, changedAttempts).status).toBe(1)
    expect(run(migrationCli, wrongRefactor).status).toBe(1)
  }, 45000)

  it('rejects generic Phase5b completion rows without qa-refactor identity', async () => {
    const root = await fixture({ refactorAgent: 'qa-reviewer' })
    expect(run(migrationCli, root).status).toBe(1)
  })

  it('accepts the active replacement canary beside a declared historical attempt', async () => {
    const root = await fixture({ canaries: [replacementCanary], historical_canaries: [historicalCanary], extraAttempts: [3] })
    const result = runExact(canaryCli, root, identityFor(3))
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain('CANARY_ONLY_VALID')
  }, 45000)

  it('fails when a reserved measured attempt exists beside the replacement canary', async () => {
    const root = await fixture({ canaries: [replacementCanary], historical_canaries: [historicalCanary], extraAttempts: [3, 2] })
    const result = runExact(canaryCli, root, identityFor(3))
    expect(result.status).toBe(1)
    expect(result.stderr).toMatch(/measured or replacement attempt exists|expected exactly one attempt directory/)
  }, 45000)

  it('fails when a third unexpected attempt exists', async () => {
    const root = await fixture({ canaries: [replacementCanary], historical_canaries: [historicalCanary], extraAttempts: [3, 4] })
    const result = runExact(canaryCli, root, identityFor(3))
    expect(result.status).toBe(1)
    expect(result.stderr).toMatch(/measured or replacement attempt exists|expected exactly one attempt directory/)
  }, 45000)

  it('fails when the configured replacement canary is missing', async () => {
    const root = await fixture({ canaries: [replacementCanary], historical_canaries: [historicalCanary] })
    expect(runExact(canaryCli, root, identityFor(3)).status).toBe(1)
  }, 45000)
})
