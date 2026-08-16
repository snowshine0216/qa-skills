import { execFile as execFileCallback } from 'node:child_process'
import { access, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../../../../../test-support/childTimeouts.mjs'
import { createProductionRuntime as createProductionRuntimeBoundary } from '../../../lib/campaign/productionRuntime.mjs'
import { readCampaignConfig } from '../../../lib/campaign/campaignConfig.mjs'

const execFile = promisify(execFileCallback)
const runGit = args => execFile('git', args, { timeout: SMALL_BINARY_TIMEOUT_MS })
const pathExists = path => access(path).then(() => true, () => false)

const createProductionRuntime = args => createProductionRuntimeBoundary({ ...args, allowLegacyFixtureForTests: true })

const [scenario, phase, outputRoot, controlRoot, repoRoot, operatorDecisionReceipt] = process.argv.slice(2)
const identity = { case_id: 'BCVE-6124', lane: 'unified', trial: 1, attempt: 1 }
const stages = ['phase0', 'phase0_5', 'phase1', 'phase2', 'phase2_5', 'phase3', 'phase4a', 'phase4c', 'phase4b', 'phase4_5', 'phase5a', 'phase5b', 'phase6', 'phase7']
const marker = name => join(controlRoot, `${scenario}.${name}`)
const waitForever = async () => new Promise(() => { setInterval(() => {}, 1_000) })
const writeMarker = async name => { await mkdir(controlRoot, { recursive: true }); await writeFile(marker(name), `${process.pid}\n`) }
const waitForMarker = async name => {
  for (;;) {
    try { await access(marker(name)); return } catch { await new Promise(resolve => setTimeout(resolve, 20)) }
  }
}
const config = await readCampaignConfig({ readFile }, join(repoRoot, 'skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/campaign.json'), join(repoRoot, 'skills/qa-plan-orchestrator/benchmarks/plan-quality/cases.json'))
const lockPath = join(outputRoot, 'inputs.lock.json')
const parentReceiptPath = join(outputRoot, 'controlled-production-inputs', 'orchestrator-receipt.json')
const lockBytes = await readFile(lockPath)
await writeFile(`${lockPath}.receipt.json`, `${JSON.stringify({ schema_version: 1, issuer: 'plan-quality-node-lock', campaign: config.id, path: lockPath, digest: createHash('sha256').update(lockBytes).digest('hex'), status: 'issued', no_replace: true })}\n`)
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const terminalArtifacts = async ({ attemptIdentity, qpoRunDir, lane }) => {
  const attemptRoot = join(outputRoot, 'trials', attemptIdentity.case_id, attemptIdentity.lane, `trial-${attemptIdentity.trial}`, `attempt-${attemptIdentity.attempt}`)
  const materializationReceiptPath = join(attemptRoot, 'approved-inputs', 'materialization.receipt.json')
  const [receiptBytes, manifestBytes] = await Promise.all([readFile(materializationReceiptPath), readFile(lane.manifest_path)])
  const receipt = JSON.parse(receiptBytes); const frozen_evidence = { manifest_path: lane.manifest_path, manifest_digest: sha(manifestBytes), approved_manifest_path: receipt.approved_manifest.path, approved_manifest_digest: receipt.approved_manifest.digest, derived_manifest_path: receipt.derived_manifest.path, derived_manifest_digest: sha(manifestBytes), materialization_receipt_path: materializationReceiptPath, materialization_receipt_digest: sha(receiptBytes), lane: attemptIdentity.lane, trial: attemptIdentity.trial }
  const childOutput = join(qpoRunDir, 'controlled-child.md')
  await Promise.all([writeFile(join(qpoRunDir, 'task.json'), JSON.stringify({ feature_id: attemptIdentity.case_id, overall_status: 'completed', current_phase: 'phase_7_finalization', frozen_evidence })), writeFile(join(qpoRunDir, 'run.json'), JSON.stringify({ finalized_at: '2026-08-01T00:00:00.000Z', frozen_evidence })), writeFile(join(qpoRunDir, 'qa_plan_final.md'), '# controlled plan\n'), writeFile(childOutput, 'controlled child\n')])
  await writeFile(`${childOutput}.dispatch-receipt.json`, JSON.stringify({ schema_version: 1, runtime: 'codex', agent_id: 'controlled-child', agent_type: 'qa-subcategory-drafter', model: 'gpt-5.6-terra', model_source: 'parent_attested_runtime', dispatched_at: '2026-08-01T00:00:00.000Z', output_path: childOutput }))
  const trace = [...stages.map(stage => ({ kind: 'stage', stage, lifecycle: 'close' })), { kind: 'step', stage: 'phase7', name: 'wiki_knowledge_injection', status: 'ok' }, { kind: 'llm', lifecycle: 'completed', agent_id: 'controlled-child', agent_name: 'qa-subcategory-drafter', output_path: childOutput }]
  await writeFile(join(qpoRunDir, 'trace.jsonl'), `${trace.map(JSON.stringify).join('\n')}\n`)
}
const command = ['after-workspace-created', 'after-workspace-intent', 'after-workspace-ready', 'during-partial-workspace'].includes(scenario) || phase === 'prime' || phase === 'first' && ['after-started', 'after-bound-disposal'].includes(scenario) ? 'run' : 'resume'
const qpoRuntimeDependencies = {
  createWorkspaceBoundary: async ({ publishWorkspaceReady, repoRoot: sourceRepo, lane } = {}) => {
    const workspacePath = join(outputRoot, 'workspaces', identity.case_id, identity.lane, 'trial-1', 'attempt-1')
    const knowledgePath = join(workspacePath, 'knowledge')
    if (scenario === 'after-started' && phase === 'first') {
      await writeMarker('workspace-prepared')
      await waitForMarker('workspace-release')
    }
    if (!await pathExists(workspacePath)) {
      await mkdir(dirname(workspacePath), { recursive: true })
      await runGit(['clone', '--shared', '--no-checkout', sourceRepo, workspacePath])
      // Sparse checkout: full tree has dir-symlinks inspect cannot hash and answer-set paths that fail frozen-root scans.
      await runGit(['-C', workspacePath, 'sparse-checkout', 'init', '--no-cone'])
      await runGit(['-C', workspacePath, 'sparse-checkout', 'set', '--no-cone', '/*', '!/skills/', '!/tools/', '!/.agents/', '!/.claude/', '!/knowledge/', '!/docs/'])
      await runGit(['-C', workspacePath, 'checkout', '--detach', lane.qpo_commit])
    }
    await mkdir(knowledgePath, { recursive: true })
    if (scenario === 'during-partial-workspace' && phase === 'first') {
      await writeMarker('partial-workspace')
      await waitForever()
    }
    const workspace = { workspacePath, knowledgePath, baselinePath: join(outputRoot, 'trials', identity.case_id, identity.lane, 'trial-1', 'attempt-1', 'approved-inputs', 'knowledge') }
    await publishWorkspaceReady({ workspace })
    if (scenario === 'after-workspace-ready' && phase === 'first') {
      await writeMarker('workspace-ready')
      await waitForever()
    }
    return workspace
  },
  afterWorkspaceIntentBoundary: async () => {
    if (scenario !== 'after-workspace-intent' || phase !== 'first') return
    await writeMarker('workspace-intent')
    await waitForever()
  },
  afterWorkspaceCreatedBoundary: async () => {
    if (scenario !== 'after-workspace-created' || phase !== 'first') return
    await writeMarker('workspace-created')
    await waitForever()
  },
  executeQpoBoundary: async ({ identity: attemptIdentity, workspace, qpoRunDir, lane }) => {
    if (scenario === 'after-bound-disposal') {
      if (phase === 'restart') { await writeMarker('forbidden-qpo-rerun'); throw new Error('A8_QPO_RERUN_FORBIDDEN') }
      await terminalArtifacts({ attemptIdentity, workspace, qpoRunDir, lane }); return { state: 'completed' }
    }
    if (phase === 'prime') return { state: 'paused', reason: 'controlled prime', qpo_run_id: join(outputRoot, 'trials', identity.case_id, identity.lane, 'trial-1', 'attempt-1', 'qpo') }
    await writeMarker(phase === 'restart' ? 'restart-qpo-entered' : 'qpo-entered')
    if (phase === 'restart') return { state: 'paused', reason: 'controlled recovery pause' }
    await waitForever()
  },
  disposeWorkspaceBoundary: async ({ identity: value }) => {
    if (phase === 'first') { await writeMarker('dispose-entered'); await waitForever() }
    if (phase === 'restart') {
      await rm(join(outputRoot, 'workspaces', value.case_id, value.lane, `trial-${value.trial}`, `attempt-${value.attempt}`), { recursive: true, force: true })
      await writeMarker('restart-disposed')
    }
  },
}
const runtime = await createProductionRuntime({ config, parsed: { command, campaign: config.id, identity, parentReceiptPath, ...(operatorDecisionReceipt ? { operatorDecisionReceipt } : {}) }, outputRoot, repoRoot, qpoRuntimeDependencies })
await runtime.execute([])
await writeMarker('restart-complete')
