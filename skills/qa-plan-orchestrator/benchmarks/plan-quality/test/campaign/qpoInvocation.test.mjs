import { describe, expect, it } from 'vitest'
import { buildQpoCommand, createQpoInvocation, qpoEnvironment } from '../../lib/campaign/qpoInvocation.mjs'
import { manifestMatchesAttempt } from '../../lib/campaign/productionQpoRuntime.mjs'

const identity = { campaign: 'golden-backtest-v1', case_id: 'BCVE-6124', lane: 'cutoff_clean', trial: 1, attempt: 1 }
const args = { identity, generatorRoot: '/generator', qpoRunDir: '/trial/qpo', knowledgeDir: '/trial/knowledge', environment: { PATH: '/bin', JIRA_TOKEN: 'secret' } }
const validManifest = { path: '/trial/qpo/spawn.json', qpo_run_dir: '/trial/qpo', identity, status: 'pending', manifest_digest: 'a'.repeat(64) }
const dependencies = overrides => ({ runQpo: async () => ({ stdout: 'SPAWN_MANIFEST: /trial/qpo/spawn.json\n' }), realpath: async path => path, resolveManifest: async () => validManifest, readPendingManifestRegistry: async () => [validManifest], relaySpawnManifest: () => {}, ...overrides })

describe('QPO invocation', () => {
  it('constructs the ordinary frozen QPO command with exact cutoff, run id, receipt, and dry-run', () => {
    const result = buildQpoCommand({ identity, generatorRoot: '/generator', manifestPath: '/frozen/manifest.json', receiptPath: '/trial/orchestrator-receipt.json', asOf: '2026-01-01T00:00:00.000Z', resume: true })
    expect(result.command).toBe('bash')
    expect(result.args).toEqual(['/generator/skills/qa-plan-orchestrator/scripts/run.sh', 'BCVE-6124', '--frozen-evidence-manifest', '/frozen/manifest.json', '--as-of', '2026-01-01T00:00:00.000Z', '--run-id', 'pq-golden-backtest-v1-BCVE-6124-cutoff_clean-t1-a1', '--dry-run', '--resume'])
    expect(result.env.PLAN_QUALITY_ORCHESTRATOR_RECEIPT).toBe('/trial/orchestrator-receipt.json')
  })

  it('passes only the validated campaign identity needed to publish a relay manifest', () => {
    const environment = qpoEnvironment({ PATH: '/bin', JIRA_TOKEN: 'secret' }, { generatorRoot: '/generator', qpoRunDir: '/trial/qpo', knowledgeDir: '/trial/knowledge', identity })
    expect(environment).toMatchObject({ PATH: '/bin', QPO_RELAY_IDENTITY: JSON.stringify(identity) })
    expect(environment).not.toHaveProperty('JIRA_TOKEN')
  })

  it('binds approved and materialized manifest digests, receipt, cutoff, coordinates, and QPO commit to task and run', () => {
    const lane = { manifest_path: '/frozen/manifest.json', as_of: '2026-01-01T00:00:00.000Z', qpo_commit: 'a'.repeat(40) }
    const manifest = { feature_id: identity.case_id, lane: identity.lane, trial: identity.trial, as_of: lane.as_of, qpo_commit: lane.qpo_commit, approved_manifest_digest: 'c'.repeat(64), materialization_receipt: '/trial/materialization.receipt.json', materialization_receipt_digest: 'd'.repeat(64) }
    const frozen = { manifest_path: lane.manifest_path, manifest_digest: 'b'.repeat(64), approved_manifest_path: '/frozen/approved.json', approved_manifest_digest: 'c'.repeat(64), derived_manifest_path: lane.manifest_path, derived_manifest_digest: 'b'.repeat(64), materialization_receipt_path: manifest.materialization_receipt, materialization_receipt_digest: 'd'.repeat(64), lane: identity.lane, trial: identity.trial }
    const materialization = { approvedManifestPath: frozen.approved_manifest_path, approvedManifestDigest: frozen.approved_manifest_digest, manifestPath: frozen.derived_manifest_path, manifestDigest: frozen.derived_manifest_digest, receiptPath: manifest.materialization_receipt, receiptDigest: frozen.materialization_receipt_digest }
    expect(manifestMatchesAttempt({ manifest, manifestDigest: frozen.manifest_digest, lane, identity, task: { frozen_evidence: frozen }, run: { frozen_evidence: frozen }, materialization })).toBe(true)
    expect(manifestMatchesAttempt({ manifest: { ...manifest, qpo_commit: 'c'.repeat(40) }, manifestDigest: frozen.manifest_digest, lane, identity, task: { frozen_evidence: frozen }, run: { frozen_evidence: frozen }, materialization })).toBe(false)
    for (const field of ['approved_manifest_path', 'approved_manifest_digest', 'derived_manifest_path', 'derived_manifest_digest', 'materialization_receipt_path', 'materialization_receipt_digest']) {
      for (const side of ['task', 'run']) {
        const changed = { ...frozen, [field]: field.endsWith('digest') ? 'e'.repeat(64) : '/tampered' }
        expect(manifestMatchesAttempt({ manifest, manifestDigest: frozen.manifest_digest, lane, identity, task: { frozen_evidence: side === 'task' ? changed : frozen }, run: { frozen_evidence: side === 'run' ? changed : frozen }, materialization })).toBe(false)
      }
    }
  })

  it('relays only a canonical same-run pending spawn manifest', async () => {
    const relayed = []
    const service = createQpoInvocation(dependencies({ relaySpawnManifest: path => relayed.push(path) }))
    await service.invoke(args)
    expect(relayed).toEqual(['/trial/qpo/spawn.json'])
  })

  it('rejects cross-campaign, foreign-run, and duplicate manifests', async () => {
    for (const manifest of [{ ...validManifest, identity: { ...identity, campaign: 'other' } }, { ...validManifest, qpo_run_dir: '/other' }]) {
      const service = createQpoInvocation(dependencies({ resolveManifest: async () => manifest }))
      await expect(service.invoke(args)).rejects.toThrow(/manifest/i)
    }
    const service = createQpoInvocation(dependencies())
    await service.invoke(args)
    await expect(service.invoke(args)).rejects.toThrow(/duplicate/i)
  })

  it('rejects a foreign physical manifest even when it self-labels as local', async () => {
    const service = createQpoInvocation(dependencies({ realpath: async path => path === '/trial/qpo' ? path : '/foreign/spawn.json' }))
    await expect(service.invoke(args)).rejects.toThrow(/manifest/i)
  })

  it('returns a durable claimed handoff without dispatching when no parent dispatcher is injected', async () => {
    const calls = []
    const store = { claim: async () => ({ claimId: 'claim-1', claim_root: '/claims', state: 'claimed' }), markDispatching: async () => { calls.push('dispatch') } }
    const service = createQpoInvocation({ ...dependencies({ relaySpawnManifest: undefined }), relayClaimStore: store, requireDurableRelay: true })
    await expect(service.invoke(args)).resolves.toMatchObject({ relay_claims: [{ claim_id: 'claim-1', claim_root: '/claims', state: 'claimed', manifest_path: '/trial/qpo/spawn.json' }] })
    expect(calls).toEqual([])
  })

  it('marks dispatching before invoking an injected parent dispatcher', async () => {
    const calls = []
    const store = { claim: async () => ({ claimId: 'claim-1', claim_root: '/claims', state: 'claimed' }), markDispatching: async () => { calls.push('mark'); return { state: 'dispatching' } }, complete: async () => {} }
    const service = createQpoInvocation({ ...dependencies({ relaySpawnManifest: async () => { calls.push('callback'); return null } }), relayClaimStore: store, requireDurableRelay: true })
    await service.invoke(args)
    expect(calls).toEqual(['mark', 'callback'])
  })
})
