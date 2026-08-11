import { createHash } from 'node:crypto'
import * as nativeFs from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createImmutablePublisher } from '../../lib/campaign/immutablePublication.mjs'
import { createInputMaterializer } from '../../lib/campaign/inputMaterialization.mjs'
import { readFrozenRuntime } from '../../../../scripts/lib/frozenEvidence/runtime.mjs'
import { bindFrozenEvidence } from '../../../../scripts/lib/frozenEvidence/phaseAdapters.mjs'
import { runPhase0 } from '../../../../scripts/lib/phase0/runPhase0.mjs'

const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const identity = Object.freeze({ campaign: 'golden-backtest-v1', case_id: 'BCVE-6124', lane: 'design_shadow', trial: 1, attempt: 1 })
const canonical = value => `${JSON.stringify(value, null, 2)}\n`
const roots = []
const knowledgeDigest = async root => {
  const walk = async path => {
    const entries = await nativeFs.readdir(path, { withFileTypes: true })
    return (await Promise.all(entries.map(entry => entry.isDirectory() ? walk(join(path, entry.name)) : Promise.resolve([join(path, entry.name)])))).flat()
  }
  const files = (await walk(root)).toSorted()
  const digest = createHash('sha256')
  for (const path of files) digest.update(path.slice(root.length + 1)).update('\0').update(await nativeFs.readFile(path)).update('\0')
  return digest.digest('hex')
}
const frozenFamilies = ({ jira, github, wiki }) => ({
  jira: { status: 'frozen', files: [{ source_path: 'jira.json', target_path: 'context/jira.md', byte_size: jira.length, sha256: sha(jira) }] },
  github: { status: 'frozen', files: [{ source_path: 'github.json', target_path: 'context/github.md', byte_size: github.length, sha256: sha(github) }] },
  wiki_knowledge: { status: 'frozen', files: [{ source_path: 'wiki.md', target_path: `context/wiki_knowledge_${identity.case_id}.md`, byte_size: wiki.length, sha256: sha(wiki) }] },
  confluence: { status: 'not_applicable', reason: 'not needed by this materialization boundary test' },
  figma: { status: 'not_applicable', reason: 'not needed by this materialization boundary test' },
  capability: { status: 'not_applicable', reason: 'not needed by this materialization boundary test' },
  knowledge_pack: { status: 'not_applicable', reason: 'not needed by this materialization boundary test' },
  deep_research: { status: 'not_applicable', reason: 'not needed by this materialization boundary test' },
  supplemental_research: { status: 'not_applicable', reason: 'not needed by this materialization boundary test' },
  xf_knowledge: { status: 'not_applicable', reason: 'not needed by this materialization boundary test' },
  google_maps_research: { status: 'not_applicable', reason: 'not needed by this materialization boundary test' },
  reference_research: { status: 'not_applicable', reason: 'not needed by this materialization boundary test' },
})

const publicationFs = writePaths => ({
  ...nativeFs,
  writeFile: async (path, bytes, options) => {
    writePaths.push(path)
    return nativeFs.writeFile(path, bytes, options)
  },
  syncFile: async path => {
    const handle = await nativeFs.open(path, 'r')
    try { await handle.sync() } finally { await handle.close() }
  },
  syncDirectory: async () => {},
})

const materializationFixture = async ({ afterDestination = async () => {}, materializationFs = nativeFs } = {}) => {
  const root = await nativeFs.mkdtemp(join(tmpdir(), 'approved-inputs-'))
  roots.push(root)
  const sourceRoot = join(root, 'source')
  const sourcePath = join(sourceRoot, 'jira.json')
  const manifestPath = join(sourceRoot, 'manifest.json')
  const attemptRoot = join(root, 'attempt')
  const writePaths = []
  await nativeFs.mkdir(sourceRoot, { recursive: true })
  await nativeFs.writeFile(sourcePath, 'approved')
  const manifest = {
    manifest_path: manifestPath,
    feature_id: identity.case_id,
    lane: identity.lane,
    trial: identity.trial,
    source_root: sourceRoot,
    families: {
      jira: {
        status: 'frozen',
        files: [{ source_path: 'jira.json', sha256: sha(Buffer.from('approved')), byte_size: 8 }],
      },
    },
  }
  const manifestBytes = Buffer.from(canonical(manifest))
  await nativeFs.writeFile(manifestPath, manifestBytes)
  const approvedInputs = Object.freeze({
    lockPath: join(root, 'inputs.lock.json'),
    lockDigest: 'a'.repeat(64),
    lane: Object.freeze({ manifest_path: manifestPath, manifest_digest: sha(manifestBytes), source_root: sourceRoot }),
  })
  const publisher = createImmutablePublisher({
    fs: publicationFs(writePaths), hashBytes: sha, canonicalJson: canonical,
    token: () => `${Date.now()}-${Math.random()}`, afterDestination,
  })
  const materializer = createInputMaterializer({ fs: materializationFs, publisher, hashBytes: sha, allowLegacyFixture: true })
  return { root, sourcePath, attemptRoot, approvedInputs, materializer, writePaths }
}

const frozenPhase0Fixture = async () => {
  const root = await nativeFs.mkdtemp(join(tmpdir(), 'materialization-phase0-'))
  roots.push(root)
  const sourceRoot = join(root, 'source'); const attemptRoot = join(root, 'attempt'); const runDir = join(root, 'run')
  const jira = Buffer.from('approved jira'); const github = Buffer.from('approved github'); const wiki = Buffer.from('approved wiki')
  await nativeFs.mkdir(sourceRoot, { recursive: true })
  await Promise.all([nativeFs.writeFile(join(sourceRoot, 'jira.json'), jira), nativeFs.writeFile(join(sourceRoot, 'github.json'), github), nativeFs.writeFile(join(sourceRoot, 'wiki.md'), wiki)])
  const manifestPath = join(sourceRoot, 'manifest.json')
  const manifest = { schema_version: 1, manifest_path: manifestPath, feature_id: identity.case_id, lane: identity.lane, trial: identity.trial, as_of: '2026-08-01T00:00:00.000Z', qpo_commit: 'b'.repeat(40), captured_at: '2026-08-01T00:00:00.000Z', source_root: sourceRoot, families: frozenFamilies({ jira, github, wiki }) }
  const manifestBytes = Buffer.from(canonical(manifest)); await nativeFs.writeFile(manifestPath, manifestBytes)
  const publisher = createImmutablePublisher({ fs: publicationFs([]), hashBytes: sha, canonicalJson: canonical, token: () => `${Date.now()}-${Math.random()}` })
  const materializer = createInputMaterializer({ fs: nativeFs, publisher, hashBytes: sha, allowLegacyFixture: true })
  return { attemptRoot, manifest, materializer, runDir, approvedInputs: { lockPath: join(root, 'inputs.lock.json'), lockDigest: 'a'.repeat(64), lane: { manifest_path: manifestPath, manifest_digest: sha(manifestBytes), source_root: sourceRoot } } }
}

afterEach(() => Promise.all(roots.splice(0).map(root => nativeFs.rm(root, { recursive: true, force: true }))))

describe('input materialization', () => {
  it('refuses legacy or non-tracked inputs unless a fixture explicitly injects compatibility', async () => {
    const fixture = await materializationFixture()
    const publisher = createImmutablePublisher({ fs: publicationFs([]), hashBytes: sha, canonicalJson: canonical })
    const production = createInputMaterializer({ fs: nativeFs, publisher, hashBytes: sha })
    await expect(production.materialize({ approvedInputs: fixture.approvedInputs, identity, attemptRoot: fixture.attemptRoot })).rejects.toThrow(/schema v2 portable corpus/i)
  })

  it('rejects a production-locked manifest without the required schema version', async () => {
    const fixture = await frozenPhase0Fixture()
    const manifestPath = fixture.approvedInputs.lane.manifest_path
    const manifest = JSON.parse(await nativeFs.readFile(manifestPath, 'utf8'))
    delete manifest.schema_version
    const manifestBytes = Buffer.from(canonical(manifest))
    await nativeFs.writeFile(manifestPath, manifestBytes)
    const approvedInputs = {
      ...fixture.approvedInputs,
      lock: { schema_version: 2, frozen_root: dirname(manifestPath) },
      lane: { ...fixture.approvedInputs.lane, manifest_coordinate: manifestPath, manifest_digest: sha(manifestBytes) },
    }
    const publisher = createImmutablePublisher({ fs: publicationFs([]), hashBytes: sha, canonicalJson: canonical })
    const production = createInputMaterializer({ fs: nativeFs, publisher, hashBytes: sha, resolveTrackedPath: async ({ path }) => path })

    await expect(production.materialize({ approvedInputs, identity, attemptRoot: fixture.attemptRoot })).rejects.toThrow(/manifest schema version/i)
  })

  it('copies only approved bytes into the attempt and emits a deterministic receipt-bound manifest', async () => {
    const fixture = await materializationFixture()
    const result = await fixture.materializer.materialize({ approvedInputs: fixture.approvedInputs, identity, attemptRoot: fixture.attemptRoot })
    const derived = JSON.parse(await nativeFs.readFile(result.manifestPath, 'utf8'))

    expect(result).toMatchObject({
      approvedManifestDigest: fixture.approvedInputs.lane.manifest_digest,
      manifestDigest: sha(await nativeFs.readFile(result.manifestPath)),
      receiptDigest: sha(await nativeFs.readFile(result.receiptPath)),
      snapshotRoot: join(fixture.attemptRoot, 'approved-inputs'),
    })
    expect(derived).toMatchObject({
      approved_manifest_digest: fixture.approvedInputs.lane.manifest_digest,
      materialization_receipt: result.receiptPath,
      source_root: result.snapshotRoot,
    })
    await expect(nativeFs.readFile(join(result.snapshotRoot, 'jira.json'), 'utf8')).resolves.toBe('approved')
  })

  it('catches the production break where QPO rereads approved receipt or knowledge outside its attempt snapshot', async () => {
    const fixture = await materializationFixture()
    const knowledgeRoot = join(fixture.root, 'knowledge')
    const receiptPath = join(fixture.root, 'orchestrator-receipt.json')
    await nativeFs.mkdir(knowledgeRoot)
    await nativeFs.writeFile(join(knowledgeRoot, 'knowledge.md'), 'frozen knowledge')
    await nativeFs.writeFile(receiptPath, '{"issuer":"parent"}\n')
    const approvedInputs = { ...fixture.approvedInputs, lock: { frozen_root: fixture.root }, lane: { ...fixture.approvedInputs.lane, knowledge_root: knowledgeRoot, knowledge_digest: await knowledgeDigest(knowledgeRoot), orchestrator_receipt_path: receiptPath } }

    const receiptBytes = await nativeFs.readFile(receiptPath)
    const result = await fixture.materializer.materialize({ approvedInputs: { ...approvedInputs, lane: { ...approvedInputs.lane, orchestrator_receipt_path: undefined } }, identity, attemptRoot: fixture.attemptRoot, validatedOrchestratorReceipt: { path: receiptPath, bytes: receiptBytes, digest: sha(receiptBytes) } })

    expect(result).toMatchObject({
      orchestratorReceiptPath: join(result.snapshotRoot, 'orchestrator-receipt.json'),
      knowledgeRoot: join(result.snapshotRoot, 'knowledge'),
    })
    await expect(nativeFs.readFile(result.orchestratorReceiptPath, 'utf8')).resolves.toContain('parent')
    await expect(nativeFs.readFile(join(result.knowledgeRoot, 'knowledge.md'), 'utf8')).resolves.toBe('frozen knowledge')
    expect(JSON.parse(await nativeFs.readFile(result.receiptPath, 'utf8'))).not.toHaveProperty('knowledge_files')
  })

  it('carries the issued materialization receipt digest through frozen runtime into Phase 0', async () => {
    const fixture = await frozenPhase0Fixture()
    const materialization = await fixture.materializer.materialize({ approvedInputs: fixture.approvedInputs, identity, attemptRoot: fixture.attemptRoot })
    const derivedManifest = JSON.parse(await nativeFs.readFile(materialization.manifestPath, 'utf8'))
    const issuedReceipt = JSON.parse(await nativeFs.readFile(materialization.receiptPath, 'utf8'))
    expect(derivedManifest).toMatchObject({ materialization_receipt: materialization.receiptPath, materialization_receipt_digest: materialization.receiptDigest })
    expect(issuedReceipt.derived_manifest).toEqual({ path: materialization.manifestPath })
    await bindFrozenEvidence({ featureId: identity.case_id, runDir: fixture.runDir, manifestPath: materialization.manifestPath, asOf: fixture.manifest.as_of })
    await expect(readFrozenRuntime({ runDir: fixture.runDir })).resolves.toMatchObject({ materializationReceiptPath: materialization.receiptPath, materializationReceiptDigest: materialization.receiptDigest })
    const savedEnv = process.env
    process.env = { ...savedEnv, FQPO_DESIGN_MAP_DIR: join(fixture.runDir, 'design'), FQPO_DESIGN_INGESTION: 'skipped', KNOWLEDGE_DIR: join(fixture.runDir, 'knowledge') }
    try {
      await expect(runPhase0(identity.case_id, fixture.runDir, { refreshKnowledge: async () => {} })).resolves.toBeUndefined()
    } finally { process.env = savedEnv }
  })

  it.each(['tampered', 'missing'])('fails closed when the derived manifest receipt digest is %s', async kind => {
    const fixture = await frozenPhase0Fixture()
    const materialization = await fixture.materializer.materialize({ approvedInputs: fixture.approvedInputs, identity, attemptRoot: fixture.attemptRoot })
    const manifest = JSON.parse(await nativeFs.readFile(materialization.manifestPath, 'utf8'))
    if (kind === 'tampered') manifest.materialization_receipt_digest = 'f'.repeat(64)
    else delete manifest.materialization_receipt_digest
    await nativeFs.writeFile(materialization.manifestPath, canonical(manifest))

    if (kind === 'tampered') {
      await bindFrozenEvidence({ featureId: identity.case_id, runDir: fixture.runDir, manifestPath: materialization.manifestPath, asOf: fixture.manifest.as_of })
      await expect(readFrozenRuntime({ runDir: fixture.runDir })).rejects.toThrow(/FROZEN_EVIDENCE_BINDING_INTEGRITY.*runtime provenance/i)
    } else {
      await bindFrozenEvidence({ featureId: identity.case_id, runDir: fixture.runDir, manifestPath: materialization.manifestPath, asOf: fixture.manifest.as_of })
      await expect(readFrozenRuntime({ runDir: fixture.runDir })).rejects.toThrow(/FROZEN_EVIDENCE_BINDING_INTEGRITY.*runtime marker is malformed/i)
    }
  })

  it.each(['leaf', 'directory'])('rejects a protected knowledge %s symlink before publication', async kind => {
    const fixture = await materializationFixture()
    const knowledgeRoot = join(fixture.root, 'knowledge'); const externalRoot = join(fixture.root, 'answer-keys')
    await nativeFs.mkdir(knowledgeRoot); await nativeFs.mkdir(externalRoot); await nativeFs.writeFile(join(externalRoot, 'secret.md'), 'SECRET-ANSWER')
    if (kind === 'leaf') await nativeFs.symlink(join(externalRoot, 'secret.md'), join(knowledgeRoot, 'knowledge.md'))
    else await nativeFs.symlink(externalRoot, join(knowledgeRoot, 'linked'))
    const approvedInputs = { ...fixture.approvedInputs, lock: { frozen_root: fixture.root }, lane: { ...fixture.approvedInputs.lane, knowledge_root: knowledgeRoot } }

    await expect(fixture.materializer.materialize({ approvedInputs, identity, attemptRoot: fixture.attemptRoot })).rejects.toThrow(/symlink|escape/i)
    expect(fixture.writePaths).toEqual([])
  })

  it('rejects a knowledge root whose trusted-root ancestor is a symlink', async () => {
    const fixture = await materializationFixture(); const external = join(fixture.root, 'answer-keys'); const linked = join(fixture.root, 'linked-parent')
    await nativeFs.mkdir(join(external, 'knowledge'), { recursive: true }); await nativeFs.writeFile(join(external, 'knowledge', 'secret.md'), 'SECRET-ANSWER'); await nativeFs.symlink(external, linked)
    const approvedInputs = { ...fixture.approvedInputs, lock: { frozen_root: fixture.root }, lane: { ...fixture.approvedInputs.lane, knowledge_root: join(linked, 'knowledge') } }

    await expect(fixture.materializer.materialize({ approvedInputs, identity, attemptRoot: fixture.attemptRoot })).rejects.toThrow(/symlink|escape/i)
    expect(fixture.writePaths).toEqual([])
  })

  it('rejects knowledge changed after lane validation before any protected publication', async () => {
    const fixture = await materializationFixture(); const knowledgeRoot = join(fixture.root, 'knowledge')
    await nativeFs.mkdir(knowledgeRoot); await nativeFs.writeFile(join(knowledgeRoot, 'knowledge.md'), 'frozen knowledge')
    const approvedInputs = { ...fixture.approvedInputs, lock: { frozen_root: fixture.root }, lane: { ...fixture.approvedInputs.lane, knowledge_root: knowledgeRoot, knowledge_digest: await knowledgeDigest(knowledgeRoot) } }

    // Simulates a mutation after ProductionQpoRuntime.validateLane succeeds,
    // immediately before this materializer is called for a fresh attempt.
    await nativeFs.writeFile(join(knowledgeRoot, 'knowledge.md'), 'changed after lane validation')

    await expect(fixture.materializer.materialize({ approvedInputs, identity: { ...identity, attempt: 2 }, attemptRoot: join(fixture.root, 'fresh-attempt') }))
      .rejects.toThrow(/knowledge snapshot drift/i)
    expect(fixture.writePaths).toEqual([])
  })

  it('rejects a symlink used as the claimed trusted frozen-root boundary', async () => {
    const fixture = await materializationFixture(); const external = join(fixture.root, 'answer-keys'); const linked = join(fixture.root, 'claimed-frozen-root')
    await nativeFs.mkdir(join(external, 'knowledge'), { recursive: true }); await nativeFs.writeFile(join(external, 'knowledge', 'secret.md'), 'SECRET-ANSWER'); await nativeFs.symlink(external, linked)
    const approvedInputs = { ...fixture.approvedInputs, lock: { frozen_root: linked }, lane: { ...fixture.approvedInputs.lane, knowledge_root: join(linked, 'knowledge') } }

    await expect(fixture.materializer.materialize({ approvedInputs, identity, attemptRoot: fixture.attemptRoot })).rejects.toThrow(/symlink|escape/i)
    expect(fixture.writePaths).toEqual([])
  })

  it('rejects an ancestor symlink swapped while protected knowledge is read', async () => {
    let linked; let source; let replacement; let swapped = false
    const materializationFs = {
      ...nativeFs,
      readFile: async (path, ...args) => {
        const bytes = await nativeFs.readFile(path, ...args)
        if (path === source && !swapped) {
          swapped = true
          await nativeFs.unlink(linked)
          await nativeFs.symlink(replacement, linked)
        }
        return bytes
      },
    }
    const fixture = await materializationFixture({ materializationFs }); const safe = join(fixture.root, 'safe'); replacement = join(fixture.root, 'answer-keys'); linked = join(fixture.root, 'linked-parent'); source = join(linked, 'knowledge', 'knowledge.md')
    await nativeFs.mkdir(join(safe, 'knowledge'), { recursive: true }); await nativeFs.mkdir(join(replacement, 'knowledge'), { recursive: true })
    await nativeFs.writeFile(join(safe, 'knowledge', 'knowledge.md'), 'frozen knowledge'); await nativeFs.writeFile(join(replacement, 'knowledge', 'knowledge.md'), 'SECRET-ANSWER'); await nativeFs.symlink(safe, linked)
    const approvedInputs = { ...fixture.approvedInputs, lock: { frozen_root: fixture.root }, lane: { ...fixture.approvedInputs.lane, knowledge_root: join(linked, 'knowledge') } }

    await expect(fixture.materializer.materialize({ approvedInputs, identity, attemptRoot: fixture.attemptRoot })).rejects.toThrow(/symlink|escape/i)
    expect(fixture.writePaths).toEqual([])
  })

  it('rejects approved source drift before any publication', async () => {
    const fixture = await materializationFixture()
    await nativeFs.writeFile(fixture.sourcePath, 'changed!')

    await expect(fixture.materializer.materialize({ approvedInputs: fixture.approvedInputs, identity, attemptRoot: fixture.attemptRoot }))
      .rejects.toThrow(/source drift/i)
    expect(fixture.writePaths).toEqual([])
  })

  it('rejects source drift that occurs after the copy publication', async () => {
    let fixture
    fixture = await materializationFixture({
      afterDestination: async ({ destination }) => {
        if (destination === join(fixture.attemptRoot, 'approved-inputs', 'jira.json')) {
          await nativeFs.writeFile(fixture.sourcePath, 'changed!')
        }
      },
    })

    await expect(fixture.materializer.materialize({ approvedInputs: fixture.approvedInputs, identity, attemptRoot: fixture.attemptRoot }))
      .rejects.toThrow(/source drift/i)
  })

  it('rejects a destination whose current bytes no longer match the approved digest', async () => {
    let fixture
    fixture = await materializationFixture({
      afterDestination: async ({ destination }) => {
        if (destination === join(fixture.attemptRoot, 'approved-inputs', 'jira.json')) {
          await nativeFs.writeFile(destination, 'tampered')
        }
      },
    })

    await expect(fixture.materializer.materialize({ approvedInputs: fixture.approvedInputs, identity, attemptRoot: fixture.attemptRoot }))
      .rejects.toThrow(/source drift/i)
  })

  it('rejects a tampered existing materialization receipt through immutable publication verification', async () => {
    const fixture = await materializationFixture()
    const first = await fixture.materializer.materialize({ approvedInputs: fixture.approvedInputs, identity, attemptRoot: fixture.attemptRoot })
    await nativeFs.writeFile(first.receiptPath, '{"tampered":true}\n')

    await expect(fixture.materializer.materialize({ approvedInputs: fixture.approvedInputs, identity, attemptRoot: fixture.attemptRoot }))
      .rejects.toThrow(/permanent drift/i)
  })

  it('reuses an exact materialization without overwriting any published bytes', async () => {
    const fixture = await materializationFixture()
    const first = await fixture.materializer.materialize({ approvedInputs: fixture.approvedInputs, identity, attemptRoot: fixture.attemptRoot })
    fixture.writePaths.splice(0)

    const second = await fixture.materializer.materialize({ approvedInputs: fixture.approvedInputs, identity, attemptRoot: fixture.attemptRoot })

    expect(second).toEqual(first)
    expect(fixture.writePaths).toEqual([])
  })

  it('rehashes current approved source bytes before reusing a materialization', async () => {
    const fixture = await materializationFixture()
    await fixture.materializer.materialize({ approvedInputs: fixture.approvedInputs, identity, attemptRoot: fixture.attemptRoot })
    await nativeFs.writeFile(fixture.sourcePath, 'changed!')

    await expect(fixture.materializer.materialize({ approvedInputs: fixture.approvedInputs, identity, attemptRoot: fixture.attemptRoot }))
      .rejects.toThrow(/source drift/i)
  })

  it('revalidates current per-file publication receipt bytes before reuse', async () => {
    const fixture = await materializationFixture()
    const first = await fixture.materializer.materialize({ approvedInputs: fixture.approvedInputs, identity, attemptRoot: fixture.attemptRoot })
    await nativeFs.writeFile(join(first.snapshotRoot, 'jira.json.receipt.json'), '{"tampered":true}\n')

    await expect(fixture.materializer.materialize({ approvedInputs: fixture.approvedInputs, identity, attemptRoot: fixture.attemptRoot }))
      .rejects.toThrow(/permanent drift/i)
  })
})
