import { createHash } from 'node:crypto'
import { execFile as execFileCallback } from 'node:child_process'
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it } from 'vitest'
import { executeCampaignCaptureWorker } from '../../lib/frozenEvidence/campaignCaptureWorker.mjs'
import { resolveRelayRequest, validateParentDispatchReceipt } from '../../lib/frozenEvidence/capture/captureRequest.mjs'
import { writeAtomicNoReplace } from '../../lib/frozenEvidence/capture/atomicOutput.mjs'
import { buildTrialManifestLedger, validateLaneLock } from '../../lib/frozenEvidence/capture/laneLock.mjs'
import { readTrustedCapturePreparation } from '../../lib/frozenEvidence/capture/trustedCaptureContract.mjs'
import { buildCampaignCaptureManifest, buildCampaignCapturePreparation, buildCampaignCaptureRequest, captureManifestPath, capturePreparationPath } from '../../lib/frozenEvidence/campaignCapture.mjs'

const dirs = []
const execFile = promisify(execFileCallback)
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const normalize = value => Array.isArray(value) ? value.map(normalize) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, normalize(value[key])])) : value
const relayArgs = ({ root, output, response }) => {
  const manifest = join(root, 'preparation', 'capture-manifest.json')
  const worker_command = `node skills/qa-plan-orchestrator/scripts/lib/frozenEvidence/campaignCaptureWorker.mjs --manifest ${manifest}`
  const source_coordinates = { campaign: 'fixture-campaign', case_id: 'BCVE-6124', lane: 'unified', family: 'jira_catalog', role: 'qa-evidence-jira', qpo_commit: 'a'.repeat(40) }
  const source_contract = { as_of: '2026-08-10T00:00:00.000Z', jira: { root_key: 'BCVE-6124' }, family: 'jira_catalog' }
  const request = { case_id: 'BCVE-6124', lane: 'unified', family: 'jira_catalog', role: 'qa-evidence-jira', output_file: output, provider_response_path: response, source_coordinates, source_contract, qpo_commit: 'a'.repeat(40), worker_command, dependency: null }
  return {
  output_file: output, provider_response_path: response, qpo_commit: 'a'.repeat(40), worker_command,
  manifest_path: manifest, source_coordinates, source_contract,
  relay_contract: { manifest_path: manifest, request_digest: digest(JSON.stringify(normalize(request))) },
  depends_on_receipt: null,
  }
}
const confluenceArgs = ({ root, output, response }) => {
  const manifest = join(root, 'preparation', 'capture-manifest.json')
  const worker_command = `node skills/qa-plan-orchestrator/scripts/lib/frozenEvidence/campaignCaptureWorker.mjs --manifest ${manifest}`
  const source_coordinates = { campaign: 'fixture-campaign', case_id: 'BCVE-6124', lane: 'unified', family: 'confluence_se', role: 'qa-evidence-confluence', qpo_commit: 'a'.repeat(40) }
  const source_contract = { as_of: '2026-08-10T00:00:00.000Z', jira: { root_key: 'BCVE-6124' }, lane_contract: { trials_required: 3, design_evidence: 'retrospective' }, confluence: { source_url: 'https://example.test/se' }, family: 'confluence_se' }
  const request = { case_id: 'BCVE-6124', lane: 'unified', family: 'confluence_se', role: 'qa-evidence-confluence', output_file: output, provider_response_path: response, source_coordinates, source_contract, qpo_commit: 'a'.repeat(40), worker_command, dependency: null }
  return { output_file: output, provider_response_path: response, qpo_commit: 'a'.repeat(40), worker_command, manifest_path: manifest, source_coordinates, source_contract, relay_contract: { manifest_path: manifest, request_digest: digest(JSON.stringify(normalize(request))) }, depends_on_receipt: null }
}
const fixture = async () => {
  const root = await mkdtemp(join(tmpdir(), 'capture-worker-')); dirs.push(root)
  const output = join(root, 'frozen-inputs', 'BCVE-6124', 'unified', 'jira_catalog.json')
  const response = `${output}.provider-response.json`
  await mkdir(join(root, 'preparation'), { recursive: true })
  await writeFile(join(root, 'preparation', 'qpo-commit.json'), JSON.stringify({ schema_version: 1, qpo_commit: 'a'.repeat(40), no_replace: true }))
  const args = relayArgs({ root, output, response })
  const contract = { case_id: 'BCVE-6124', lane: 'unified', family: 'jira_catalog', role: 'qa-evidence-jira', output_file: output, provider_response_path: response, source_coordinates: args.source_coordinates, source_contract: args.source_contract, qpo_commit: args.qpo_commit, worker_command: args.worker_command, dependency: null }
  const preparation = { schema_version: 1, kind: 'qpo-frozen-evidence-capture-contract', campaign: 'fixture-campaign', qpo_commit: 'a'.repeat(40), contracts: [contract] }
  args.relay_contract.preparation_path = join(root, 'preparation', 'capture-contract.json')
  args.relay_contract.preparation_contract_digest = digest(JSON.stringify(normalize(preparation.contracts)))
  await writeFile(join(root, 'preparation', 'capture-contract.json'), JSON.stringify(preparation))
  await writeFile(join(root, 'preparation', 'capture-manifest.json'), JSON.stringify({ requests: [{ case_id: 'BCVE-6124', lane: 'unified', family: 'jira_catalog', dispatch: { agentName: 'qa-evidence-jira', args } }] }))
  await mkdir(join(root, 'frozen-inputs', 'BCVE-6124', 'unified'), { recursive: true })
  await writeFile(response, JSON.stringify({ schema_version: 1, status: 'complete', coordinates: { case_id: 'BCVE-6124', lane: 'unified', family: 'jira_catalog' }, payload: { tree: { root_key: 'BCVE-6124', edges: [] }, issues: [{ key: 'BCVE-6124', fields: { description: null, created: '2026-08-01T00:00:00.000Z', issuetype: { name: 'Feature' } }, description_complete: true, comments_complete: true, comments: [], comment_pagination: { complete: true, page_ledger: [{ page: 1, status: 'terminal' }] } }], expected_issue_keys: ['BCVE-6124'], pagination: { complete: true, page_ledger: [{ page: 1, status: 'terminal' }] }, source_partition: { as_of: '2026-08-10T00:00:00.000Z', rows: [{ key: 'BCVE-6124', type: 'Feature', created: '2026-08-01T00:00:00.000Z', excluded: false, reason: null, note: 'feature under test — never excluded' }], included_keys: ['BCVE-6124'], excluded_keys: [], unresolved_keys: [] }, truncated: false } }))
  return { root, output, response, manifestPath: join(root, 'preparation', 'capture-manifest.json'), preparation }
}

const execute = (input, args) => executeCampaignCaptureWorker({ ...args, trustedPreparationFor: async () => input.preparation })

afterEach(async () => Promise.all(dirs.splice(0).map(dir => rm(dir, { recursive: true, force: true }))))

describe('campaign capture worker', () => {
  it('accepts an exact case-scoped relay anchored to a case-scoped persisted preparation', async () => {
    const outputRoot = await mkdtemp(join(tmpdir(), 'case-scoped-relay-')); dirs.push(outputRoot)
    const caseId = 'BCVE-6124'; const manifestPath = captureManifestPath(outputRoot, caseId); const preparationPath = capturePreparationPath(outputRoot, caseId)
    const config = { id: 'fixture-campaign', cases: [caseId], lanes: ['unified'], laneContracts: { unified: { trials_required: 3, design_evidence: 'retrospective' } }, designSources: { [caseId]: {} }, captureContracts: { [caseId]: { as_of: '2026-08-10T00:00:00.000Z' } }, qpoCommit: 'a'.repeat(40) }
    const preparation = buildCampaignCapturePreparation({ config, outputRoot, manifestPath })
    const manifest = await buildCampaignCaptureManifest({ config, outputRoot, preparation, manifestPath, preparationPath })
    const request = manifest.requests[0]; const args = request.dispatch.args
    await mkdir(dirname(manifestPath), { recursive: true }); await mkdir(join(outputRoot, 'preparation'), { recursive: true })
    await writeFile(join(outputRoot, 'preparation', 'qpo-commit.json'), JSON.stringify({ schema_version: 1, qpo_commit: config.qpoCommit, no_replace: true }))
    await writeFile(preparationPath, JSON.stringify(preparation)); await writeFile(manifestPath, JSON.stringify(manifest))

    let trustedInput
    await expect(resolveRelayRequest({ outputRoot, caseId, lane: request.lane, family: request.family, manifestPath, outputPath: args.output_file, providerResponsePath: args.provider_response_path, trustedPreparationFor: async input => { trustedInput = input; return preparation } })).resolves.toMatchObject({ case_id: caseId, dispatch: { args: { manifest_path: manifestPath } } })
    expect(trustedInput).toMatchObject({ campaignId: 'fixture-campaign' })
  })

  it('carries the exact configured Figma N/A reason into the capture contract', () => {
    const outputRoot = '/tmp/figma-na-contract'
    const caseId = 'BCFR-4963'
    const reason = 'No approved Figma design exists for BCFR-4963.'
    const config = {
      id: 'fixture-campaign', cases: [caseId], lanes: ['unified'],
      laneContracts: { unified: { trials_required: 3, design_evidence: 'retrospective' } },
      designSources: { [caseId]: { figma_url: null, figma_not_applicable_reason: reason } },
      captureContracts: { [caseId]: { as_of: '2026-08-10T00:00:00.000Z' } },
      qpoCommit: 'a'.repeat(40),
    }

    const request = buildCampaignCaptureRequest({ config, outputRoot, caseId, lane: 'unified', family: 'figma' })

    const envelope = request.dispatch ?? request.openclaw
    expect(envelope.args.source_contract.figma.not_applicable_reason).toBe(reason)
    expect(envelope.args.task).toContain(JSON.stringify(reason))
  })

  it('derives the full capture contract from the pinned Git blob, not mutable worktree bytes', async () => {
    const root = await mkdtemp(join(tmpdir(), 'trusted-capture-contract-')); dirs.push(root)
    const path = join(root, 'skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/campaign.json')
    const committed = { schema_version: 1, campaign_id: 'golden-backtest-v1', cases: ['BCVE-6124', 'BCFR-4963', 'BCED-5432'], lanes: { unified: { trials_required: 3, design_evidence: 'retrospective' } }, design_sources: { 'BCVE-6124': { figma_url: 'https://figma.test/committed', figma_views: ['16:100'] }, 'BCFR-4963': {}, 'BCED-5432': {} }, capture_contracts: { 'BCVE-6124': { as_of: '2026-08-10T00:00:00.000Z' }, 'BCFR-4963': { as_of: '2026-08-10T00:00:00.000Z' }, 'BCED-5432': { as_of: '2026-08-10T00:00:00.000Z' } } }
    await mkdir(dirname(path), { recursive: true }); await writeFile(path, JSON.stringify(committed))
    await execFile('git', ['-C', root, 'init']); await execFile('git', ['-C', root, 'config', 'user.email', 'test@example.com']); await execFile('git', ['-C', root, 'config', 'user.name', 'Test']); await execFile('git', ['-C', root, 'add', '.']); await execFile('git', ['-C', root, 'commit', '-m', 'capture config'])
    const { stdout } = await execFile('git', ['-C', root, 'rev-parse', 'HEAD'])
    await writeFile(path, JSON.stringify({ ...committed, design_sources: { ...committed.design_sources, 'BCVE-6124': { figma_url: 'https://figma.test/mutable', figma_views: ['16:100'] } } }))

    const trusted = await readTrustedCapturePreparation({ outputRoot: join(root, 'output'), qpoCommit: stdout.trim(), repoRoot: root })
    const caseManifest = captureManifestPath(join(root, 'output'), 'BCVE-6124')
    const caseTrusted = await readTrustedCapturePreparation({ outputRoot: join(root, 'output'), qpoCommit: stdout.trim(), manifestPath: caseManifest, repoRoot: root })

    expect(trusted.contracts).toHaveLength(33)
    expect(trusted.contracts.find(row => row.case_id === 'BCVE-6124' && row.lane === 'unified' && row.family === 'figma')?.source_contract.figma.source_url).toBe('https://figma.test/committed')
    expect(caseTrusted.contracts.find(row => row.case_id === 'BCVE-6124' && row.lane === 'unified' && row.family === 'jira_catalog')?.worker_command).toContain(`--manifest ${caseManifest}`)
  })

  it('derives a one-case contract from a future configured campaign blob', async () => {
    const root = await mkdtemp(join(tmpdir(), 'trusted-canonical-contract-')); dirs.push(root)
    const campaignId = 'future-cohort'
    const path = join(root, `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/${campaignId}/campaign.json`)
    const committed = {
      schema_version: 1, campaign_id: campaignId, cases: ['BCVE-6124'],
      lanes: { unified: { trials_required: 1, design_evidence: 'required' } },
      design_sources: { 'BCVE-6124': { se_url: 'https://wiki.test/maps', figma_url: 'https://figma.test/maps', figma_views: ['16:100'] } },
      capture_contracts: { 'BCVE-6124': { as_of: '2026-08-10T00:00:00.000Z' } },
    }
    await mkdir(dirname(path), { recursive: true }); await writeFile(path, JSON.stringify(committed))
    await execFile('git', ['-C', root, 'init']); await execFile('git', ['-C', root, 'config', 'user.email', 'test@example.com']); await execFile('git', ['-C', root, 'config', 'user.name', 'Test']); await execFile('git', ['-C', root, 'add', '.']); await execFile('git', ['-C', root, 'commit', '-m', 'canonical capture config'])
    const { stdout } = await execFile('git', ['-C', root, 'rev-parse', 'HEAD'])

    const trusted = await readTrustedCapturePreparation({ outputRoot: join(root, 'output'), qpoCommit: stdout.trim(), campaignId, repoRoot: root })

    expect(trusted).toMatchObject({ campaign: campaignId })
    expect(trusted.contracts).toHaveLength(11)
    expect(trusted.contracts.every(row => row.case_id === 'BCVE-6124' && row.lane === 'unified')).toBe(true)
    expect(trusted.contracts.find(row => row.family === 'figma')?.source_contract.lane_contract.design_evidence).toBe('required')
  })

  it('rejects a pinned campaign with an invalid design-evidence policy', async () => {
    const root = await mkdtemp(join(tmpdir(), 'trusted-capture-policy-')); dirs.push(root)
    const campaignId = 'future-cohort'
    const path = join(root, `skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/${campaignId}/campaign.json`)
    const committed = {
      schema_version: 1, campaign_id: campaignId, cases: ['QAT-9001'],
      lanes: { unified: { trials_required: 1, design_evidence: 'sometimes' } },
      design_sources: { 'QAT-9001': {} }, capture_contracts: { 'QAT-9001': { as_of: '2026-08-10T00:00:00.000Z' } },
    }
    await mkdir(dirname(path), { recursive: true }); await writeFile(path, JSON.stringify(committed))
    await execFile('git', ['-C', root, 'init']); await execFile('git', ['-C', root, 'config', 'user.email', 'test@example.com']); await execFile('git', ['-C', root, 'config', 'user.name', 'Test']); await execFile('git', ['-C', root, 'add', '.']); await execFile('git', ['-C', root, 'commit', '-m', 'invalid policy'])
    const { stdout } = await execFile('git', ['-C', root, 'rev-parse', 'HEAD'])

    await expect(readTrustedCapturePreparation({ outputRoot: join(root, 'output'), qpoCommit: stdout.trim(), campaignId, repoRoot: root })).rejects.toThrow(/complete configured campaign coordinates/i)
  })

  it('rejects a foreign valid commit after a coordinated mutable pin, preparation, and relay rewrite', async () => {
    const repoRoot = await mkdtemp(join(tmpdir(), 'trusted-capture-head-')); dirs.push(repoRoot)
    const outputRoot = join(repoRoot, 'output')
    const campaignPath = join(repoRoot, 'skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/golden-backtest-v1/campaign.json')
    const raw = figmaUrl => ({ schema_version: 1, campaign_id: 'golden-backtest-v1', cases: ['BCVE-6124', 'BCFR-4963', 'BCED-5432'], lanes: { unified: { trials_required: 3, design_evidence: 'retrospective' } }, design_sources: { 'BCVE-6124': { figma_url: figmaUrl, figma_views: ['16:100'] }, 'BCFR-4963': {}, 'BCED-5432': {} }, capture_contracts: { 'BCVE-6124': { as_of: '2026-08-10T00:00:00.000Z' }, 'BCFR-4963': { as_of: '2026-08-10T00:00:00.000Z' }, 'BCED-5432': { as_of: '2026-08-10T00:00:00.000Z' } } })
    const config = (qpoCommit, figmaUrl) => ({ id: 'golden-backtest-v1', cases: ['BCVE-6124', 'BCFR-4963', 'BCED-5432'], lanes: ['unified'], laneContracts: raw(figmaUrl).lanes, designSources: raw(figmaUrl).design_sources, captureContracts: raw(figmaUrl).capture_contracts, qpoCommit })
    await mkdir(dirname(campaignPath), { recursive: true }); await writeFile(campaignPath, JSON.stringify(raw('https://figma.test/canonical')))
    await execFile('git', ['-C', repoRoot, 'init']); await execFile('git', ['-C', repoRoot, 'config', 'user.email', 'test@example.com']); await execFile('git', ['-C', repoRoot, 'config', 'user.name', 'Test']); await execFile('git', ['-C', repoRoot, 'add', '.']); await execFile('git', ['-C', repoRoot, 'commit', '-m', 'canonical'])
    const { stdout: canonical } = await execFile('git', ['-C', repoRoot, 'rev-parse', 'HEAD'])
    await writeFile(campaignPath, JSON.stringify(raw('https://figma.test/foreign'))); await execFile('git', ['-C', repoRoot, 'add', '.']); await execFile('git', ['-C', repoRoot, 'commit', '-m', 'foreign'])
    const { stdout: foreign } = await execFile('git', ['-C', repoRoot, 'rev-parse', 'HEAD'])
    await execFile('git', ['-C', repoRoot, 'checkout', '--detach', canonical.trim()])
    const foreignConfig = config(foreign.trim(), 'https://figma.test/foreign')
    const preparation = buildCampaignCapturePreparation({ config: foreignConfig, outputRoot })
    const request = buildCampaignCaptureRequest({ config: foreignConfig, outputRoot, caseId: 'BCVE-6124', lane: 'unified', family: 'jira_catalog', preparation })
    const args = request.dispatch.args
    await mkdir(dirname(args.output_file), { recursive: true }); await mkdir(join(outputRoot, 'preparation'), { recursive: true })
    await writeFile(join(outputRoot, 'preparation', 'qpo-commit.json'), JSON.stringify({ schema_version: 1, qpo_commit: foreign.trim(), no_replace: true }))
    await writeFile(capturePreparationPath(outputRoot), JSON.stringify(preparation))
    await writeFile(args.manifest_path, JSON.stringify({ requests: [request] }))
    await writeFile(args.provider_response_path, JSON.stringify({ schema_version: 1, status: 'complete', coordinates: { case_id: request.case_id, lane: request.lane, family: request.family }, payload: { tree: { root_key: 'BCVE-6124', edges: [] }, issues: [{ key: 'BCVE-6124', fields: { description: null, created: '2026-08-01T00:00:00.000Z', issuetype: { name: 'Feature' } }, description_complete: true, comments_complete: true, comments: [], comment_pagination: { complete: true, page_ledger: [{ page: 1, status: 'terminal' }] } }], pagination: { complete: true, page_ledger: [{ page: 1, status: 'terminal' }] }, source_partition: { as_of: '2026-08-10T00:00:00.000Z', rows: [{ key: 'BCVE-6124', type: 'Feature', created: '2026-08-01T00:00:00.000Z', excluded: false, reason: null, note: 'feature under test — never excluded' }], included_keys: ['BCVE-6124'], excluded_keys: [], unresolved_keys: [] }, truncated: false } }))

    await expect(executeCampaignCaptureWorker({ outputRoot, caseId: request.case_id, lane: request.lane, family: request.family, manifestPath: args.manifest_path, providerResponsePath: args.provider_response_path, trustedPreparationFor: input => readTrustedCapturePreparation({ ...input, repoRoot }) })).rejects.toThrow(/HEAD commit/i)
    await expect(readFile(args.output_file)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('accepts the standard parent-attested Codex receipt without a nonstandard digest field', () => {
    const receipt = { schema_version: 1, runtime: 'codex', agent_id: 'frozen-BCVE-6124-unified-jira_catalog', agent_type: 'qa-evidence-jira', model: 'gpt-5.6-terra', model_source: 'parent_attested_runtime', profile_digest: 'a'.repeat(64), dispatched_at: '2026-08-10T00:00:00.000Z', output_path: '/frozen/jira.json' }
    const attestation = { schema_version: 1, issuer: 'plan-quality-codex-parent', status: 'completed', no_replace: true, output_path: '/frozen/jira.json', output_digest: 'b'.repeat(64) }
    expect(validateParentDispatchReceipt({ receipt, attestation, outputPath: '/frozen/jira.json', outputDigest: 'b'.repeat(64) })).toMatchObject({ runtime: 'codex', output_path: '/frozen/jira.json' })
    expect(() => validateParentDispatchReceipt({ receipt, attestation: { ...attestation, issuer: 'capture-child' }, outputPath: '/frozen/jira.json', outputDigest: 'b'.repeat(64) })).toThrow(/attestation/i)
  })

  it('creates one immutable manifest coordinate per possible lane trial and forbids attempt receipts in Stage 4 locks', () => {
    const ledger = buildTrialManifestLedger({ frozenRoot: '/frozen', caseId: 'BCVE-6124', lane: 'unified', laneContract: { trials_required: 3, design_evidence: 'retrospective' }, asOf: '2026-08-10T00:00:00.000Z', qpoCommit: 'a'.repeat(40), families: { jira: { status: 'frozen', files: [] } } })
    expect(ledger.map(row => row.trial)).toEqual([1, 2, 3])
    const lock = { case_id: 'BCVE-6124', lane: 'unified', frozen_root: '/frozen', qpo_commit: 'a'.repeat(40), knowledge_root: '/frozen/knowledge', knowledge_digest: 'b'.repeat(64), knowledge_provenance_id: 'snapshot-1', manifest_ledger: ledger.map(({ manifest, ...row }) => row) }
    expect(validateLaneLock({ lock, caseId: 'BCVE-6124', lane: 'unified', expectedTrials: 3 })).toMatchObject({ manifest_ledger: expect.any(Array) })
    expect(() => validateLaneLock({ lock: { ...lock, orchestrator_receipt_path: '/frozen/receipt.json' }, caseId: 'BCVE-6124', lane: 'unified', expectedTrials: 3 })).toThrow(/attempt receipt/i)
  })
  it('publishes deterministic canonical family bytes and never authors a dispatch receipt', async () => {
    const input = await fixture()
    const args = { outputRoot: input.root, caseId: 'BCVE-6124', lane: 'unified', family: 'jira_catalog', manifestPath: input.manifestPath, providerResponsePath: input.response }
    const first = await execute(input, args)
    const bytes = await readFile(input.output)

    expect(first).toMatchObject({ output_path: input.output, output_digest: digest(bytes) })
    await expect(readFile(`${input.output}.dispatch-receipt.json`)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('fails closed without publishing when provider status or schema is incomplete', async () => {
    const input = await fixture()
    await writeFile(input.response, JSON.stringify({ schema_version: 1, status: 'failed', coordinates: { case_id: 'BCVE-6124', lane: 'unified', family: 'jira_catalog' }, payload: {} }))

    await expect(execute(input, { outputRoot: input.root, caseId: 'BCVE-6124', lane: 'unified', family: 'jira_catalog', manifestPath: input.manifestPath, providerResponsePath: input.response })).rejects.toThrow(/provider.*complete|issues/i)
    await expect(readFile(input.output)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('rejects a symlinked provider response before reading or publishing it', async () => {
    const input = await fixture()
    const outside = join(input.root, 'outside-provider.json')
    await writeFile(outside, await readFile(input.response))
    await rm(input.response)
    await symlink(outside, input.response)

    await expect(execute(input, { outputRoot: input.root, caseId: 'BCVE-6124', lane: 'unified', family: 'jira_catalog', manifestPath: input.manifestPath, providerResponsePath: input.response })).rejects.toThrow(/provider response.*regular|symbolic link/i)
    await expect(readFile(input.output)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('rejects a relay request without a trusted pinned commit before publishing', async () => {
    const input = await fixture()
    const manifestPath = input.manifestPath
    const relay = JSON.parse(await readFile(manifestPath, 'utf8'))
    delete relay.requests[0].dispatch.args.qpo_commit
    await writeFile(manifestPath, JSON.stringify(relay))

    await expect(execute(input, { outputRoot: input.root, caseId: 'BCVE-6124', lane: 'unified', family: 'jira_catalog', manifestPath, providerResponsePath: input.response })).rejects.toThrow(/pinned QPO commit/i)
    await expect(readFile(input.output)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('rejects provider-owned Jira inventories instead of defaulting to its result keys', async () => {
    const input = await fixture()
    const relay = JSON.parse(await readFile(input.manifestPath, 'utf8'))
    delete relay.requests[0].dispatch.args.source_contract.jira.root_key
    await writeFile(input.manifestPath, JSON.stringify(relay))

    await expect(execute(input, { outputRoot: input.root, caseId: 'BCVE-6124', lane: 'unified', family: 'jira_catalog', manifestPath: input.manifestPath, providerResponsePath: input.response })).rejects.toThrow(/authoritative source contract/i)
    await expect(readFile(input.output)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('rejects a coordinated relay and mutable preparation rewrite against the trusted contract anchor', async () => {
    const input = await fixture()
    const output = join(input.root, 'frozen-inputs', 'BCVE-6124', 'unified', 'figma.json')
    const response = `${output}.provider-response.json`
    const manifest = input.manifestPath
    const source_coordinates = { campaign: 'fixture-campaign', case_id: 'BCVE-6124', lane: 'unified', family: 'figma', role: 'qa-evidence-figma', qpo_commit: 'a'.repeat(40) }
    const anchoredContract = { case_id: 'BCVE-6124', lane: 'unified', family: 'figma', role: 'qa-evidence-figma', output_file: output, provider_response_path: response, source_coordinates, source_contract: { as_of: '2026-08-10T00:00:00.000Z', jira: { root_key: 'BCVE-6124' }, figma: { source_url: 'https://figma.test/canonical', requested_view_ids: ['16:100'] }, family: 'figma' }, qpo_commit: 'a'.repeat(40), worker_command: `node skills/qa-plan-orchestrator/scripts/lib/frozenEvidence/campaignCaptureWorker.mjs --manifest ${manifest}`, dependency: { campaign: 'fixture-campaign', case_id: 'BCVE-6124', lane: 'unified', family: 'confluence_se', agent_id: 'frozen-BCVE-6124-unified-confluence_se', agent_type: 'qa-evidence-confluence', output_path: join(input.root, 'frozen-inputs', 'BCVE-6124', 'unified', 'confluence_se.json'), receipt_path: join(input.root, 'frozen-inputs', 'BCVE-6124', 'unified', 'confluence_se.json.dispatch-receipt.json'), attestation_path: join(input.root, 'frozen-inputs', 'BCVE-6124', 'unified', 'confluence_se.json.output-attestation.json') } }
    const preparation = { schema_version: 1, kind: 'qpo-frozen-evidence-capture-contract', campaign: 'fixture-campaign', qpo_commit: 'a'.repeat(40), contracts: [anchoredContract] }
    await mkdir(dirname(output), { recursive: true })
    await writeFile(join(input.root, 'preparation', 'capture-contract.json'), JSON.stringify(preparation))
    const rewritten = { ...anchoredContract, source_contract: { ...anchoredContract.source_contract, figma: { source_url: 'https://figma.test/foreign', requested_view_ids: ['16:100'] } }, dependency: null }
    const rewrittenPreparation = { ...preparation, contracts: [rewritten] }
    const args = { output_file: output, provider_response_path: response, qpo_commit: rewritten.qpo_commit, worker_command: rewritten.worker_command, manifest_path: manifest, source_coordinates: rewritten.source_coordinates, source_contract: rewritten.source_contract, depends_on_receipt: null, depends_on_attestation_path: null, depends_on: null, relay_contract: { manifest_path: manifest, request_digest: digest(JSON.stringify(normalize(rewritten))), preparation_path: join(input.root, 'preparation', 'capture-contract.json'), preparation_contract_digest: digest(JSON.stringify(normalize(rewrittenPreparation.contracts))) } }
    await writeFile(join(input.root, 'preparation', 'capture-contract.json'), JSON.stringify(rewrittenPreparation))
    await writeFile(manifest, JSON.stringify({ requests: [{ case_id: 'BCVE-6124', lane: 'unified', family: 'figma', dispatch: { agentName: 'qa-evidence-figma', args } }] }))
    await writeFile(response, JSON.stringify({ schema_version: 1, status: 'complete', coordinates: { case_id: 'BCVE-6124', lane: 'unified', family: 'figma' }, payload: { source_url: 'https://figma.test/foreign', requested_view_ids: ['16:100'], views: [{ requested_view: '16:100', captured_view: '16:100', bytes_sha256: 'b'.repeat(64) }] } }))

    await expect(executeCampaignCaptureWorker({ outputRoot: input.root, caseId: 'BCVE-6124', lane: 'unified', family: 'figma', manifestPath: manifest, providerResponsePath: response, trustedPreparationFor: async () => preparation })).rejects.toThrow(/pinned trusted capture contract/i)
    await expect(readFile(output)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('requires a regular persisted commit pin before publishing', async () => {
    const input = await fixture()
    const pin = join(input.root, 'preparation', 'qpo-commit.json')
    const foreign = join(input.root, 'foreign-pin.json')
    await writeFile(foreign, JSON.stringify({ schema_version: 1, qpo_commit: 'a'.repeat(40), no_replace: true }))
    await rm(pin)
    await symlink(foreign, pin)

    await expect(execute(input, { outputRoot: input.root, caseId: 'BCVE-6124', lane: 'unified', family: 'jira_catalog', manifestPath: input.manifestPath, providerResponsePath: input.response })).rejects.toThrow(/regular file/i)
    await expect(readFile(input.output)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('publishes Confluence only for the authorized unified source URL', async () => {
    const input = await fixture()
    const output = join(input.root, 'frozen-inputs', 'BCVE-6124', 'unified', 'confluence_se.json')
    const response = `${output}.provider-response.json`
    const args = confluenceArgs({ root: input.root, output, response })
    const contract = { case_id: 'BCVE-6124', lane: 'unified', family: 'confluence_se', role: 'qa-evidence-confluence', output_file: output, provider_response_path: response, source_coordinates: args.source_coordinates, source_contract: args.source_contract, qpo_commit: args.qpo_commit, worker_command: args.worker_command, dependency: null }
    const preparation = { schema_version: 1, kind: 'qpo-frozen-evidence-capture-contract', campaign: 'fixture-campaign', qpo_commit: 'a'.repeat(40), contracts: [contract] }
    args.relay_contract.preparation_path = join(input.root, 'preparation', 'capture-contract.json')
    args.relay_contract.preparation_contract_digest = digest(JSON.stringify(normalize(preparation.contracts)))
    await writeFile(join(input.root, 'preparation', 'capture-contract.json'), JSON.stringify(preparation))
    await mkdir(join(input.root, 'frozen-inputs', 'BCVE-6124', 'unified'), { recursive: true })
    await writeFile(input.manifestPath, JSON.stringify({ requests: [{ case_id: 'BCVE-6124', lane: 'unified', family: 'confluence_se', dispatch: { agentName: 'qa-evidence-confluence', args } }] }))
    await writeFile(response, JSON.stringify({ schema_version: 1, status: 'complete', coordinates: { case_id: 'BCVE-6124', lane: 'unified', family: 'confluence_se' }, payload: { source_url: 'https://example.test/foreign', views: [{ requested_view: 'overview', captured_view: 'overview', bytes_sha256: 'b'.repeat(64) }] } }))
    await expect(executeCampaignCaptureWorker({ outputRoot: input.root, caseId: 'BCVE-6124', lane: 'unified', family: 'confluence_se', manifestPath: input.manifestPath, providerResponsePath: response, trustedPreparationFor: async () => preparation })).rejects.toThrow(/Confluence source URL/i)
    const exportedBody = join(dirname(output), 'provider-artifacts', 'design.md')
    const exportedBytes = Buffer.from('# Complete design\n')
    await mkdir(dirname(exportedBody), { recursive: true })
    await writeFile(exportedBody, exportedBytes)
    await writeFile(response, JSON.stringify({ schema_version: 1, status: 'complete', coordinates: { case_id: 'BCVE-6124', lane: 'unified', family: 'confluence_se' }, payload: { source_url: 'https://example.test/se', exported_body: { path: exportedBody, sha256: digest(exportedBytes), byte_size: exportedBytes.length, complete: true } } }))
    await expect(executeCampaignCaptureWorker({ outputRoot: input.root, caseId: 'BCVE-6124', lane: 'unified', family: 'confluence_se', manifestPath: input.manifestPath, providerResponsePath: response, trustedPreparationFor: async () => preparation })).resolves.toMatchObject({ output_path: output })
  })

  it('never replaces a pre-existing output under publication contention', async () => {
    const input = await fixture()
    await Promise.allSettled([writeAtomicNoReplace({ path: input.output, bytes: Buffer.from('one') }), writeAtomicNoReplace({ path: input.output, bytes: Buffer.from('two') })])
    expect(['one', 'two']).toContain((await readFile(input.output, 'utf8')))
  })
})
