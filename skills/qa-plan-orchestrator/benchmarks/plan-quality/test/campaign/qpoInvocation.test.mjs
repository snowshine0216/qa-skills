import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildQpoCommand, createQpoInvocation, executeQpo, frozenDesignEnvironment, qpoEnvironment, qpoExitFailure, sealedGeneratorRoot } from '../../lib/campaign/qpoInvocation.mjs'
import { manifestMatchesAttempt } from '../../lib/campaign/productionQpoRuntime.mjs'

const identity = { campaign: 'golden-backtest-v1', case_id: 'BCVE-6124', lane: 'unified', trial: 1, attempt: 1 }
const args = { identity, generatorRoot: '/generator', qpoRunDir: '/trial/qpo', knowledgeDir: '/trial/knowledge', environment: { PATH: '/bin', JIRA_TOKEN: 'secret' } }
const validManifest = { path: '/trial/qpo/spawn.json', qpo_run_dir: '/trial/qpo', identity, status: 'pending', manifest_digest: 'a'.repeat(64) }
const dependencies = overrides => ({ runQpo: async () => ({ stdout: 'SPAWN_MANIFEST: /trial/qpo/spawn.json\n' }), realpath: async path => path, resolveManifest: async () => validManifest, readPendingManifestRegistry: async () => [validManifest], relaySpawnManifest: () => {}, ...overrides })
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..', '..')
const runSh = join(repoRoot, 'skills/qa-plan-orchestrator/scripts/run.sh')
const sha = value => createHash('sha256').update(value).digest('hex')

const writeFrozenManifest = (path) => {
  const source = '# BCVE-6124\n'
  const notApplicable = name => ({ status: 'not_applicable', reason: `${name} is outside this subprocess fixture.` })
  const families = Object.fromEntries(['jira', 'github', 'confluence', 'figma', 'wiki_knowledge', 'capability', 'knowledge_pack', 'deep_research', 'supplemental_research', 'xf_knowledge', 'google_maps_research', 'reference_research'].map(name => [name, notApplicable(name)]))
  families.jira = { status: 'frozen', files: [{ source_path: 'jira.md', target_path: 'context/jira_issue_BCVE-6124.md', byte_size: Buffer.byteLength(source), sha256: sha(source) }] }
  families.confluence = { status: 'not_applicable', reason: 'The configured policy excludes design evidence.' }
  writeFileSync(join(dirname(path), 'jira.md'), source)
  writeFileSync(path, `${JSON.stringify({
    schema_version: 1, manifest_path: path, feature_id: identity.case_id, lane: identity.lane, trial: identity.trial,
    as_of: '2026-01-01T00:00:00.000Z', qpo_commit: 'b'.repeat(40), captured_at: '2026-08-01T00:00:00.000Z',
    families,
  }, null, 2)}\n`)
}

describe('QPO invocation', () => {
  it('constructs the ordinary frozen QPO command with exact cutoff, run id, receipt, and dry-run', () => {
    const result = buildQpoCommand({ identity, generatorRoot: '/generator', manifestPath: '/frozen/manifest.json', receiptPath: '/trial/orchestrator-receipt.json', asOf: '2026-01-01T00:00:00.000Z', resume: true })
    expect(result.command).toBe('bash')
    expect(result.args).toEqual(['/generator/skills/qa-plan-orchestrator/scripts/run.sh', 'BCVE-6124', '--frozen-evidence-manifest', '/frozen/manifest.json', '--as-of', '2026-01-01T00:00:00.000Z', '--run-id', 'pq-golden-backtest-v1-BCVE-6124-unified-t1-a1', '--dry-run', '--generator', 'comprehensive', '--resume'])
    expect(result.env.PLAN_QUALITY_ORCHESTRATOR_RECEIPT).toBe('/trial/orchestrator-receipt.json')
  })

  it('passes an explicit absolute execution-gate assignment source through the QPO CLI', () => {
    const result = buildQpoCommand({
      identity, generatorRoot: '/generator', manifestPath: '/frozen/manifest.json',
      receiptPath: '/trial/orchestrator-receipt.json', asOf: '2026-01-01T00:00:00.000Z',
      resume: true, executionGateAssignmentsPath: '/approved/gates.json',
    })
    expect(result.args).toContain('--execution-gate-assignments-file')
    expect(result.args).toContain('/approved/gates.json')
    expect(() => buildQpoCommand({
      identity, generatorRoot: '/generator', manifestPath: '/frozen/manifest.json',
      receiptPath: '/trial/orchestrator-receipt.json', asOf: '2026-01-01T00:00:00.000Z',
      executionGateAssignmentsPath: 'relative.json',
    })).toThrow(/absolute/i)
  })

  it('passes only the validated campaign identity needed to publish a relay manifest', () => {
    const environment = qpoEnvironment({ PATH: '/bin', JIRA_TOKEN: 'secret' }, { generatorRoot: '/generator', qpoRunDir: '/trial/qpo', knowledgeDir: '/trial/knowledge', identity })
    expect(environment).toMatchObject({ PATH: '/bin', QPO_RELAY_IDENTITY: JSON.stringify(identity) })
    expect(environment).not.toHaveProperty('JIRA_TOKEN')
  })

  it('forwards FQPO_FEATURE_TYPE and still strips collapse confirmation', () => {
    const environment = qpoEnvironment({
      PATH: '/bin',
      FQPO_FEATURE_TYPE: 'feature_type=parity-port capability_applicability=not-applicable',
      FQPO_CONFIRM_COLLAPSE: 'yes',
      JIRA_TOKEN: 'secret',
    }, { generatorRoot: '/generator', qpoRunDir: '/trial/qpo', knowledgeDir: '/trial/knowledge', identity })
    expect(environment.FQPO_FEATURE_TYPE).toBe('feature_type=parity-port capability_applicability=not-applicable')
    expect(environment).not.toHaveProperty('FQPO_CONFIRM_COLLAPSE')
    expect(environment).not.toHaveProperty('JIRA_TOKEN')
  })

  it('maps an explicit receipt-bound design exclusion to the QPO skip environment without enabling live retrieval', () => {
    const environment = frozenDesignEnvironment({
      designEvidence: 'excluded',
      approvedLane: { families: { confluence: { status: 'not_applicable', reason: 'The configured policy excludes design evidence.' } } },
      materializedManifest: { families: { confluence: { status: 'not_applicable', reason: 'The configured policy excludes design evidence.' } } },
      inputLockDigest: 'a'.repeat(64),
      materializationReceiptDigest: 'b'.repeat(64),
    })
    expect(environment).toEqual({ FQPO_DESIGN_INGESTION: 'skipped' })
    expect(environment).not.toHaveProperty('FQPO_ENABLE_CONFLUENCE_RETRIEVAL')
  })

  it('passes a signed materialized design exclusion through the real run.sh subprocess as --no-design', () => {
    const root = mkdtempSync(join(tmpdir(), 'qpo-cutoff-no-design-'))
    try {
      const manifestPath = join(root, 'manifest.json'); const runDir = join(root, 'run'); const phaseStub = join(root, 'phase-stub.mjs')
      mkdirSync(runDir, { recursive: true }); writeFrozenManifest(manifestPath)
      writeFileSync(phaseStub, "console.log(`phase:${process.argv[2]}:${process.env.FQPO_DESIGN_INGESTION || 'unset'}`)\nconsole.log('SPAWN_MANIFEST: test')\n")
      const designEnvironment = frozenDesignEnvironment({
        designEvidence: 'excluded',
        approvedLane: { families: { confluence: { status: 'not_applicable', reason: 'The configured policy excludes design evidence.' } } },
        materializedManifest: { families: { confluence: { status: 'not_applicable', reason: 'The configured policy excludes design evidence.' } } },
        inputLockDigest: 'a'.repeat(64), materializationReceiptDigest: 'b'.repeat(64),
      })
      const command = buildQpoCommand({ identity, generatorRoot: repoRoot, manifestPath, receiptPath: join(root, 'receipt.json'), asOf: '2026-01-01T00:00:00.000Z', noDesign: designEnvironment.FQPO_DESIGN_INGESTION === 'skipped' })
      expect(command.args).toContain('--no-design')
      const result = spawnSync(command.command, command.args, { cwd: repoRoot, encoding: 'utf8', timeout: 60_000, env: { ...process.env, ...command.env, ...designEnvironment, FQPO_RUN_DIR: runDir, FQPO_RUN_PHASE_BIN: phaseStub } })

      expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(0)
      expect(result.stdout).toContain('phase:phase0:skipped')
      expect(result.stdout).not.toContain('HALT_DESIGN_LINK_UNCONFIRMED')
    } finally { rmSync(root, { recursive: true, force: true }) }
  }, 70_000)

  it('keeps ordinary materialized design-provider ingestion for a frozen Confluence family', () => {
    const designMapDir = '/trial/backtest-design-map'
    expect(frozenDesignEnvironment({
      designEvidence: 'required',
      approvedLane: { families: { confluence: { status: 'frozen' }, figma: { status: 'frozen' } } },
      materializedManifest: { families: { confluence: { status: 'frozen' }, figma: { status: 'frozen' } } },
      designMapDir,
      inputLockDigest: 'a'.repeat(64),
      materializationReceiptDigest: 'b'.repeat(64),
    })).toEqual({ FQPO_DESIGN_MAP_DIR: designMapDir })
  })

  it('passes a frozen backtest design URL through the existing Phase 0 declaration channel without adding the live CLI flag', () => {
    const root = mkdtempSync(join(tmpdir(), 'qpo-frozen-design-url-'))
    try {
      const manifestPath = join(root, 'manifest.json'); const runDir = join(root, 'run'); const phaseStub = join(root, 'phase-stub.mjs')
      mkdirSync(runDir, { recursive: true }); writeFrozenManifest(manifestPath)
      writeFileSync(phaseStub, "console.log(`phase:${process.argv[2]}:${process.env.FQPO_DESIGN_MAP_DIR || 'unset'}`)\nconsole.log('SPAWN_MANIFEST: test')\n")
      const designMapDir = join(root, 'backtest-design-map')
      const designEnvironment = frozenDesignEnvironment({
        designEvidence: 'required',
        approvedLane: { families: { confluence: { status: 'frozen' }, figma: { status: 'frozen' } } },
        materializedManifest: { families: { confluence: { status: 'frozen' }, figma: { status: 'frozen' } } },
        designMapDir,
        inputLockDigest: 'a'.repeat(64), materializationReceiptDigest: 'b'.repeat(64),
      })
      const command = buildQpoCommand({ identity, generatorRoot: repoRoot, manifestPath, receiptPath: join(root, 'receipt.json'), asOf: '2026-01-01T00:00:00.000Z' })

      expect(command.args).not.toContain('--confluence-url')
      expect(command.args).not.toContain('--no-design')
      const result = spawnSync(command.command, command.args, { cwd: repoRoot, encoding: 'utf8', timeout: 60_000, env: { ...process.env, ...command.env, ...designEnvironment, FQPO_RUN_DIR: runDir, FQPO_RUN_PHASE_BIN: phaseStub } })

      expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(0)
      expect(result.stdout).toContain(`phase:phase0:${designMapDir}`)
      expect(result.stdout).not.toContain('HALT_DESIGN_LINK_UNCONFIRMED')
    } finally { rmSync(root, { recursive: true, force: true }) }
  }, 70_000)

  it.each([
    ['approved', { status: 'not_applicable', reason: 'missing approved Figma' }, { status: 'frozen' }],
    ['materialized', { status: 'frozen' }, undefined],
  ])('rejects %s Figma that is not frozen for required design', (_label, approvedFigma, materializedFigma) => {
    expect(() => frozenDesignEnvironment({
      designEvidence: 'required',
      approvedLane: { families: { confluence: { status: 'frozen' }, figma: approvedFigma } },
      materializedManifest: { families: { confluence: { status: 'frozen' }, figma: materializedFigma } },
      inputLockDigest: 'a'.repeat(64),
      materializationReceiptDigest: 'b'.repeat(64),
    })).toThrow(/required design.*Figma|Figma.*required design/i)
  })

  it('never converts a required unified design contract into --no-design', () => {
    const frozen = frozenDesignEnvironment({
      designEvidence: 'required',
      approvedLane: { families: { confluence: { status: 'frozen' }, figma: { status: 'frozen' } } },
      materializedManifest: { families: { confluence: { status: 'frozen' }, figma: { status: 'frozen' } } },
      designMapDir: '/trial/backtest-design-map',
      inputLockDigest: 'a'.repeat(64),
      materializationReceiptDigest: 'b'.repeat(64),
    })
    const command = buildQpoCommand({
      identity: { ...identity, campaign: 'future-cohort', lane: 'unified' },
      generatorRoot: '/generator', manifestPath: '/frozen/manifest.json',
      receiptPath: '/trial/orchestrator-receipt.json', asOf: '2026-01-01T00:00:00.000Z',
      noDesign: frozen.FQPO_DESIGN_INGESTION === 'skipped',
    })

    expect(command.args).not.toContain('--no-design')
    expect(() => frozenDesignEnvironment({
      designEvidence: 'required',
      approvedLane: { families: { confluence: { status: 'not_applicable', reason: 'The configured policy excludes design evidence.' } } },
      materializedManifest: { families: { confluence: { status: 'not_applicable', reason: 'The configured policy excludes design evidence.' } } },
      inputLockDigest: 'a'.repeat(64), materializationReceiptDigest: 'b'.repeat(64),
    })).toThrow(/required design|design ingestion/i)
  })

  it.each([
    [{}, {}],
    [{ status: 'not_applicable', reason: 'operator says no design' }, { status: 'not_applicable', reason: 'operator says no design' }],
    [{ status: 'frozen' }, { status: 'not_applicable', reason: 'The configured policy excludes design evidence.' }],
    [{ status: 'unknown' }, { status: 'unknown' }],
  ])('fails closed for missing, ambiguous, or disagreeing design status', (approvedConfluence, materializedConfluence) => {
    expect(() => frozenDesignEnvironment({
      approvedLane: { families: { confluence: approvedConfluence } },
      materializedManifest: { families: { confluence: materializedConfluence } },
      inputLockDigest: 'a'.repeat(64),
      materializationReceiptDigest: 'b'.repeat(64),
    })).toThrow(/design ingestion/i)
  })

  it('retains bounded, sanitized stdout and stderr for a nonzero QPO halt', () => {
    const error = qpoExitFailure({ exitCode: 7, stdout: 'HALT_DESIGN_LINK_UNCONFIRMED\nJIRA_TOKEN=secret', stderr: 'phase zero stopped' })
    expect(error.message).toContain('HALT_DESIGN_LINK_UNCONFIRMED')
    expect(error.message).toContain('phase zero stopped')
    expect(error.message).not.toContain('secret')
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

  it('refuses to point executeQpo or invoke at a dirty checkout generator root', async () => {
    const workspace = { workspacePath: '/sealed/workspace', knowledgePath: '/sealed/workspace/knowledge' }
    expect(sealedGeneratorRoot({ workspace })).toBe(workspace.workspacePath)
    expect(() => sealedGeneratorRoot({ workspace, generatorRoot: '/dirty/checkout' })).toThrow(/generatorRoot|sealed/i)
    expect(() => sealedGeneratorRoot({ workspace, orchestratorRoot: '/dirty/checkout' })).toThrow(/orchestratorRoot|sealed/i)
    await expect(executeQpo({
      identity, workspace, qpoRunDir: '/trial/qpo', lane: { manifest_path: '/m', orchestrator_receipt_path: '/r', as_of: '2026-01-01T00:00:00.000Z' },
      orchestratorRoot: '/dirty/checkout',
    })).rejects.toThrow(/orchestratorRoot|sealed/i)
    const service = createQpoInvocation(dependencies())
    await expect(service.invoke({ ...args, workspace, generatorRoot: '/dirty/checkout' })).rejects.toThrow(/generatorRoot|sealed/i)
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
