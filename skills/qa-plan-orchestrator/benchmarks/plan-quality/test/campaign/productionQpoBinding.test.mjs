import { createHash } from 'node:crypto'
import { access, appendFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createImmutablePublisher } from '../../lib/campaign/immutablePublication.mjs'
import { createDurableBindingVerifier, createProductionQpoBinding } from '../../lib/campaign/productionQpoBinding.mjs'
import { QPO_PHASE_ROWS } from '../../lib/campaign/qpoRunBinding.mjs'

const identity = Object.freeze({ campaign: 'golden-backtest-v1', case_id: 'BCVE-6124', lane: 'unified', trial: 1, attempt: 1 })
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const canonicalJson = value => `${JSON.stringify(value)}\n`
const publisher = async ({ afterDestination, afterReceipt } = {}) => {
  const fs = await import('node:fs/promises')
  return createImmutablePublisher({ fs: { ...fs, syncFile: async path => { const handle = await fs.open(path, 'r'); try { await handle.sync() } finally { await handle.close() } }, syncDirectory: async () => {} }, hashBytes: sha, canonicalJson, token: () => Math.random().toString(16).slice(2), afterDestination, afterReceipt })
}
const exists = path => access(path).then(() => true, () => false)
const receipt = ({ destination, digest }) => ({ destination, destination_digest: digest, identity, no_replace: true })
const writeProof = async ({ path, bytes }) => {
  await writeFile(path, bytes)
  const digest = sha(bytes); const receiptPath = `${path}.receipt.json`
  await writeFile(receiptPath, canonicalJson(receipt({ destination: path, digest })))
  return { path, digest, receipt_path: receiptPath }
}
const durableFixture = async ({ bindingPublished = true } = {}) => {
  const root = await mkdtemp(join(tmpdir(), 'qpo-durable-binding-')); const sourceRoot = join(root, 'sources'); await mkdir(sourceRoot); const sourceNames = ['task', 'run', 'trace', 'plan', 'input_lock', 'receipt']
  const sources = Object.fromEntries(await Promise.all(sourceNames.map(async name => {
    const path = join(sourceRoot, name); const bytes = Buffer.from(name === 'trace' ? `${JSON.stringify({ schema_version: 1, kind: 'invocation', ts: '2026-08-12T00:00:00.000Z', run_id: 'qpo', stage: 'phase0', attempt: 1, entry: 'frozenEvidence/phaseAdapters.mjs', params: { frozen_evidence: { manifest_digest: 'a'.repeat(64) } }, prompt_paths: [], manifest_path: null })}\n` : `${name}\n`); await writeFile(path, bytes); return [name, { path, digest: sha(bytes), identity }]
  })))
  const manifestPath = join(sourceRoot, 'manifest'); const materializationReceiptPath = join(sourceRoot, 'materialization-receipt.json'); const materializationReceipt = { schema_version: 1, issuer: 'plan-quality-input-materializer', status: 'issued', identity, approved_lock: { path: join(root, 'inputs.lock.json'), digest: 'b'.repeat(64) }, approved_manifest: { path: join(root, 'approved.json'), digest: 'a'.repeat(64) }, derived_manifest: { path: manifestPath }, files: [{ original: { path: join(root, 'approved-source.json'), digest: 'c'.repeat(64) }, materialized: { path: join(root, 'approved-inputs/source.json'), digest: 'c'.repeat(64) } }], no_replace: true }
  await writeFile(materializationReceiptPath, canonicalJson(materializationReceipt))
  const materializationReceiptDigest = sha(await readFile(materializationReceiptPath)); const manifestBytes = Buffer.from(canonicalJson({ materialization_receipt: materializationReceiptPath, materialization_receipt_digest: materializationReceiptDigest })); await writeFile(manifestPath, manifestBytes); sources.manifest = { path: manifestPath, digest: sha(manifestBytes), identity }
  const materialization = { approved_manifest_digest: materializationReceipt.approved_manifest.digest, manifest: sources.manifest, receipt: { path: materializationReceiptPath, digest: materializationReceiptDigest, identity }, snapshot_root: join(root, 'approved-inputs') }
  const discoveryPath = join(root, 'qpo', 'discovery.json'); await (await import('node:fs/promises')).mkdir(join(root, 'qpo'), { recursive: true })
  const workspaceExecutionPath = join(root, 'qpo', 'workspace-execution-receipt.json')
  const workspaceExecutionReceipt = { schema_version: 1, issuer: 'plan-quality-workspace-execution', identity, qpo_commit: 'b'.repeat(40), workspace_head: 'b'.repeat(40), workspace_path: join(root, 'workspace'), tree_digest: 'd'.repeat(64), no_replace: true }
  await writeFile(workspaceExecutionPath, canonicalJson(workspaceExecutionReceipt))
  const workspace_execution = { path: workspaceExecutionPath, digest: sha(await readFile(workspaceExecutionPath)), identity }
  const discovery = { identity, trace: QPO_PHASE_ROWS.map(phase => ({ phase, status: 'terminal' })), hook: { phase: 'phase7', status: 'terminal' }, sources, materialization }
  const discoveryProof = await writeProof({ path: discoveryPath, bytes: Buffer.from(canonicalJson(discovery)) })
  const issuedProof = await writeProof({ path: join(root, 'qpo', 'issued-receipt.json'), bytes: Buffer.from('{"issued":true}\n') })
  const childProof = await writeProof({ path: join(root, 'archive-child.json'), bytes: Buffer.from('child') })
  const diffProof = await writeProof({ path: join(root, 'knowledge.diff'), bytes: Buffer.from('diff') })
  const binding = { ok: true, identity, hook: discovery.hook, sources, materialization, workspace_execution, publications: { discovery: discoveryProof, issued_receipt: issuedProof }, child_receipt_validation: { ok: true }, archives: { child_receipts: { destination: childProof.path, destination_digest: childProof.digest, receipt_path: childProof.receipt_path, identity, no_replace: true }, knowledge_diff: { destination: diffProof.path, destination_digest: diffProof.digest, receipt_path: diffProof.receipt_path, identity, no_replace: true } } }
  const bindingPath = join(root, 'qpo-binding.json'); const bindingBytes = Buffer.from(canonicalJson(binding)); const bindingDigest = sha(bindingBytes)
  if (bindingPublished) await writeProof({ path: bindingPath, bytes: bindingBytes })
  return { root, binding, bindingPath, bindingBytes, bindingDigest, sources, materialization, workspace_execution, discoveryProof, issuedProof, childProof, diffProof, workspacePath: join(root, 'workspace') }
}
const durableProofCases = Object.freeze([
  ['binding receipt', fixture => `${fixture.bindingPath}.receipt.json`],
  ...['task', 'run', 'trace', 'plan', 'manifest', 'input_lock', 'receipt']
    .map(name => [`captured source coordinate: ${name}`, fixture => fixture.sources[name].path]),
  ['materialization receipt coordinate', fixture => fixture.materialization.receipt.path],
  ['workspace-execution receipt', fixture => fixture.workspace_execution.path],
  ['discovery publication receipt', fixture => fixture.discoveryProof.receipt_path],
  ['issued publication receipt', fixture => fixture.issuedProof.receipt_path],
  ['child archive destination', fixture => fixture.childProof.path],
  ['child archive receipt', fixture => fixture.childProof.receipt_path],
  ['knowledge-diff destination', fixture => fixture.diffProof.path],
  ['knowledge-diff receipt', fixture => fixture.diffProof.receipt_path],
])
const proofMutations = Object.freeze([
  ['tampered bytes', path => writeFile(path, Buffer.from('tampered'))],
  ['missing file', path => rm(path)],
])
const durableService = async ({ fixture, deriveBinding = async () => { throw new Error('must not rediscover') }, afterBindingPublished } = {}) => {
  const verifier = createDurableBindingVerifier({ readJson: path => readFile(path, 'utf8').then(JSON.parse), readFile, hashFile: async path => sha(await readFile(path)), phaseRows: QPO_PHASE_ROWS })
  const immutable = await publisher()
  let removed = 0
  const service = createProductionQpoBinding({
    bindingPath: () => fixture.bindingPath, readBinding: async path => ({ ...JSON.parse(await readFile(path, 'utf8')), binding_digest: sha(await readFile(path)) }), deriveBinding,
    publish: immutable.publish, verifyPublishedBinding: verifier, workspacePresent: async () => exists(fixture.workspacePath), disposeWorkspace: async () => { removed += 1 }, verifyArchiveReceipt: async args => (await verifier({ ...args, path: fixture.bindingPath })).ok, afterBindingPublished,
  })
  return { service, removed: () => removed }
}

describe('immutable QPO binding publication', () => {
  it('adopts an orphaned destination only when its bytes rederive exactly', async () => {
    const root = await mkdtemp(join(tmpdir(), 'qpo-publication-'))
    const destination = join(root, 'binding.json')
    const receiptPath = join(root, 'binding.receipt.json')
    const bytes = Buffer.from('{"binding":"stable"}\n')
    await writeFile(destination, bytes)
    const publication = await publisher()
    const receipt = { destination, destination_digest: sha(bytes), identity }
    await expect(publication.publish({ destination, receiptPath, expectedBytes: bytes, receipt })).resolves.toMatchObject({ reused: true, digest: sha(bytes) })
    await expect(readFile(receiptPath, 'utf8')).resolves.toBe(canonicalJson(receipt))
    await expect(publication.publish({ destination, receiptPath, expectedBytes: Buffer.from('changed'), receipt })).rejects.toThrow(/drift/i)
  })

  it('rejects a receipt without its destination and never overwrites either record', async () => {
    const root = await mkdtemp(join(tmpdir(), 'qpo-publication-'))
    const destination = join(root, 'binding.json')
    const receiptPath = join(root, 'binding.receipt.json')
    const bytes = Buffer.from('binding')
    const publication = await publisher()
    await writeFile(receiptPath, canonicalJson({ destination, destination_digest: sha(bytes), identity }))
    await expect(publication.publish({ destination, receiptPath, expectedBytes: bytes, receipt: { destination, destination_digest: sha(bytes), identity } })).rejects.toThrow(/receipt.*destination|drift/i)
  })

  it('recovers injected failures after destination and receipt publication without overwriting', async () => {
    const root = await mkdtemp(join(tmpdir(), 'qpo-publication-')); const destination = join(root, 'binding.json'); const receiptPath = join(root, 'binding.receipt.json'); const bytes = Buffer.from('binding'); const receipt = { destination, destination_digest: sha(bytes), identity }
    const destinationFailure = await publisher({ afterDestination: async () => { throw new Error('injected after destination') } })
    await expect(destinationFailure.publish({ destination, receiptPath, expectedBytes: bytes, receipt })).rejects.toThrow('injected after destination')
    await expect((await publisher()).publish({ destination, receiptPath, expectedBytes: bytes, receipt })).resolves.toMatchObject({ reused: true })
    const receiptFailure = await publisher({ afterReceipt: async () => { throw new Error('injected after receipt') } })
    await expect(receiptFailure.publish({ destination, receiptPath, expectedBytes: bytes, receipt })).rejects.toThrow('injected after receipt')
    await expect((await publisher()).publish({ destination, receiptPath, expectedBytes: bytes, receipt })).resolves.toMatchObject({ reused: true, receipt_reused: true })
  })

  it('reuses a durable binding and disposes only after binding verification', async () => {
    let discovers = 0
    let disposed = 0
    const binding = createProductionQpoBinding({
      bindingPath: () => '/trial/qpo-binding.json',
      readBinding: async () => null,
      deriveBinding: async () => { discovers += 1; return { bytes: Buffer.from('{"ok":true}\n'), receipt: { identity }, publications: [] } },
      publish: async ({ expectedBytes }) => ({ digest: sha(expectedBytes), reused: false }),
      verifyPublishedBinding: async ({ identity: value, bindingDigest }) => ({ ok: value === identity && bindingDigest === sha(Buffer.from('{"ok":true}\n')) }),
      workspacePresent: async () => true,
      disposeWorkspace: async () => { disposed += 1 },
      verifyArchiveReceipt: async () => true,
    })
    const prepared = await binding.prepareBinding({ identity, qpo: { workspace: { workspacePath: '/workspace' } } })
    await expect(binding.verifyBinding({ identity, bindingDigest: prepared.binding_digest })).resolves.toMatchObject({ ok: true })
    await expect(binding.disposeBoundWorkspace({ identity, bindingDigest: prepared.binding_digest })).resolves.toMatchObject({ disposed: true })
    expect(discovers).toBe(1)
    expect(disposed).toBe(1)
  })

  it('fails closed for any weak binding or archive proof, including an absent workspace', async () => {
    let removed = 0; let strong = false
    const binding = createProductionQpoBinding({
      bindingPath: () => '/trial/qpo-binding.json', readBinding: async () => ({ binding_digest: 'a'.repeat(64) }), deriveBinding: async () => { throw new Error('must not rediscover') }, publish: async () => { throw new Error('must not publish') },
      verifyPublishedBinding: async () => ({ ok: strong }), workspacePresent: async () => false, disposeWorkspace: async () => { removed += 1 }, verifyArchiveReceipt: async () => false,
    })
    await expect(binding.prepareBinding({ identity })).rejects.toThrow(/binding verification/i)
    strong = true
    await expect(binding.disposeBoundWorkspace({ identity, bindingDigest: 'a'.repeat(64) })).rejects.toThrow(/archive/i)
    expect(removed).toBe(0)
  })

  it('reuses a strongly verified existing binding without QPO rediscovery and retries absent disposal', async () => {
    let verifies = 0
    const digest = 'b'.repeat(64)
    const binding = createProductionQpoBinding({
      bindingPath: () => '/trial/qpo-binding.json', readBinding: async () => ({ binding_digest: digest }), deriveBinding: async () => { throw new Error('must not rediscover') }, publish: async () => { throw new Error('must not publish') },
      verifyPublishedBinding: async () => { verifies += 1; return { ok: true } }, workspacePresent: async () => false, disposeWorkspace: async () => { throw new Error('must not dispose') }, verifyArchiveReceipt: async () => true,
    })
    await expect(binding.prepareBinding({ identity })).resolves.toMatchObject({ reused: true, binding_digest: digest })
    await expect(binding.disposeBoundWorkspace({ identity, bindingDigest: digest })).resolves.toMatchObject({ disposed: true, reused: true })
    expect(verifies).toBe(2)
  })

  it('recovers a real post-binding-publication crash without rediscovery or republishing', async () => {
    const fixture = await durableFixture({ bindingPublished: false }); await writeFile(fixture.workspacePath, 'present'); let derives = 0; let crash = true
    const deriveBinding = async () => { derives += 1; return { bytes: fixture.bindingBytes, receipt: receipt({ destination: fixture.bindingPath, digest: fixture.bindingDigest }), publications: [] } }
    const { service, removed } = await durableService({ fixture, deriveBinding, afterBindingPublished: async () => { if (crash) { crash = false; throw new Error('injected after binding publication') } } })
    await expect(service.prepareBinding({ identity, qpo: {} })).rejects.toThrow('injected after binding publication')
    await expect(service.prepareBinding({ identity, qpo: {} })).resolves.toMatchObject({ reused: true, binding_digest: fixture.bindingDigest })
    await expect(service.disposeBoundWorkspace({ identity, bindingDigest: fixture.bindingDigest })).resolves.toMatchObject({ disposed: true })
    expect({ derives, removed: removed() }).toEqual({ derives: 1, removed: 1 }); await rm(fixture.root, { recursive: true, force: true })
  })

  it('rejects a durable binding that omits the workspace-execution receipt', async () => {
    const fixture = await durableFixture()
    const { workspace_execution: _omitted, ...binding } = fixture.binding
    await writeProof({ path: fixture.bindingPath, bytes: Buffer.from(canonicalJson(binding)) })
    const { service } = await durableService({ fixture })

    await expect(service.verifyBinding({ identity, bindingDigest: sha(await readFile(fixture.bindingPath)) })).rejects.toThrow(/binding verification/i)
    await rm(fixture.root, { recursive: true, force: true })
  })

  it('rejects a durable binding whose workspace-execution receipt was tampered', async () => {
    const fixture = await durableFixture()
    const tampered = Buffer.from(canonicalJson({
      schema_version: 1, issuer: 'foreign', identity, qpo_commit: 'b'.repeat(40),
      workspace_head: 'b'.repeat(40), workspace_path: fixture.workspacePath, tree_digest: 'd'.repeat(64), no_replace: true,
    }))
    await writeFile(fixture.workspace_execution.path, tampered)
    const binding = { ...fixture.binding, workspace_execution: { ...fixture.workspace_execution, digest: sha(tampered) } }
    const bindingBytes = Buffer.from(canonicalJson(binding))
    await writeProof({ path: fixture.bindingPath, bytes: bindingBytes })
    const { service } = await durableService({ fixture })

    await expect(service.verifyBinding({ identity, bindingDigest: sha(bindingBytes) })).rejects.toThrow(/binding verification/i)
    await rm(fixture.root, { recursive: true, force: true })
  })

  it('accepts only replay-identical rows appended to a bound trace prefix', async () => {
    const fixture = await durableFixture()
    const original = JSON.parse((await readFile(fixture.sources.trace.path, 'utf8')).trim())
    await appendFile(fixture.sources.trace.path, `${JSON.stringify({ ...original, ts: '2026-08-12T00:01:00.000Z' })}\n`)
    const { service } = await durableService({ fixture })

    await expect(service.verifyBinding({ identity, bindingDigest: fixture.bindingDigest })).resolves.toMatchObject({ ok: true })

    await appendFile(fixture.sources.trace.path, `${JSON.stringify({ ...original, ts: '2026-08-12T00:02:00.000Z', attempt: 2 })}\n`)
    await expect(service.verifyBinding({ identity, bindingDigest: fixture.bindingDigest })).rejects.toThrow(/binding verification/i)
    await rm(fixture.root, { recursive: true, force: true })
  })

  describe.each(durableProofCases)('%s', (_proofName, proofPath) => {
    it.each(proofMutations)('fails closed for %s without workspace removal', async (_mutationName, mutateProof) => {
      const fixture = await durableFixture()
      await mutateProof(proofPath(fixture))
      await writeFile(fixture.workspacePath, 'present')
      const { service, removed } = await durableService({ fixture })

      await expect(service.prepareBinding({ identity, qpo: {} })).rejects.toThrow(/binding verification/i)
      await expect(service.verifyBinding({ identity, bindingDigest: fixture.bindingDigest })).rejects.toThrow(/binding verification/i)
      await expect(service.disposeBoundWorkspace({ identity, bindingDigest: fixture.bindingDigest })).rejects.toThrow(/binding verification|archive/i)
      expect(removed()).toBe(0)
      await rm(fixture.root, { recursive: true, force: true })
    })
  })
})
