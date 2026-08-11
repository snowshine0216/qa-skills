import { access, appendFile, link, lstat, mkdir, open, readFile, readdir, realpath, unlink, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { dirname, join, relative } from 'node:path'
import { createImmutablePublisher } from '../../../lib/campaign/immutablePublication.mjs'
import { createInputMaterializer } from '../../../lib/campaign/inputMaterialization.mjs'
import { createQpoInvocation } from '../../../lib/campaign/qpoInvocation.mjs'
import { createQpoRunBinding } from '../../../lib/campaign/qpoRunBinding.mjs'
import { validateChildReceipts, validateOrchestratorReceipt } from '../../../lib/campaign/orchestratorReceipt.mjs'

const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const canonical = value => `${JSON.stringify(value, null, 2)}\n`
const same = (left, right) => ['campaign', 'case_id', 'lane', 'trial', 'attempt'].every(key => left?.[key] === right?.[key])
const attemptRoot = (root, identity) => join(root, 'trials', identity.case_id, identity.lane, `trial-${identity.trial}`, `attempt-${identity.attempt}`)
const exists = path => access(path).then(() => true, () => false)
const writeNoReplaceOrReuse = async (path, bytes) => writeFile(path, bytes, { flag: 'wx' }).catch(async error => {
  if (error?.code !== 'EEXIST' || !Buffer.from(await readFile(path)).equals(Buffer.from(bytes))) throw error
})

const materializeFixtureInputs = async ({ outputRoot, identity, receipt }) => {
  const lockPath = join(outputRoot, 'inputs.lock.json'); const lockBytes = await readFile(lockPath); const lock = JSON.parse(lockBytes); const lockDigest = sha(lockBytes)
  const approvedRoot = join(outputRoot, 'frozen'); const approvedPath = join(approvedRoot, 'approved-inputs-manifest.json')
  const families = Object.fromEntries(Object.entries(lock.families ?? {}).map(([name, family]) => [name, family?.status === 'frozen' ? { ...family, files: family.files.map(file => ({ ...file, source_path: relative(approvedRoot, file.path) })) } : family]))
  const approved = { feature_id: identity.case_id, lane: identity.lane, trial: identity.trial, as_of: '2026-07-31', qpo_commit: receipt.qpo_commit, source_root: approvedRoot, families }
  const approvedBytes = Buffer.from(canonical(approved)); await writeNoReplaceOrReuse(approvedPath, approvedBytes); const approvedDigest = sha(approvedBytes)
  const syncFile = async path => { const handle = await open(path, 'r'); try { await handle.sync() } finally { await handle.close() } }
  const publisher = createImmutablePublisher({ fs: { readFile, writeFile, mkdir, link, unlink, syncFile, syncDirectory: syncFile }, hashBytes: sha, canonicalJson: canonical })
  const materializer = createInputMaterializer({ fs: { readFile, writeFile, mkdir, readdir, lstat, realpath }, publisher, hashBytes: sha, allowLegacyFixture: true })
  const result = await materializer.materialize({ approvedInputs: { lockPath, lockDigest, lane: { manifest_path: approvedPath, manifest_digest: approvedDigest } }, identity, attemptRoot: attemptRoot(outputRoot, identity) })
  return { approved_manifest_digest: result.approvedManifestDigest, manifest: { identity, path: result.manifestPath, digest: result.manifestDigest }, receipt: { identity, path: result.receiptPath, digest: result.receiptDigest }, snapshot_root: result.snapshotRoot, ...result,
    lane: { manifest_path: result.manifestPath, manifest_digest: result.manifestDigest, approved_manifest_path: approvedPath, approved_manifest_digest: approvedDigest, materialization_receipt_path: result.receiptPath, materialization_receipt_digest: result.receiptDigest } }
}

const executeBoundary = async ({ qpoRunDir, mode, identity, lane, materialization, operation }) => {
  const bytes = await readFile(lane.manifest_path)
  if (sha(bytes) !== lane.manifest_digest || lane.manifest_path !== materialization.manifestPath || lane.manifest_digest !== materialization.manifestDigest) throw new Error('FIXTURE_SOURCE: execution boundary did not receive the derived lane')
  const evidence = { mode, identity, lane, materialization, plan_exists_before: await exists(join(qpoRunDir, 'qa_plan_final.md')) }
  await appendFile(join(qpoRunDir, 'execution-boundary.jsonl'), `${JSON.stringify(evidence)}\n`)
  return operation()
}

const createRunner = ({ io, outputRoot, fixture, adapters, boundaries }) => async ({ identity, resumeIdentity }) => boundaries.fixture('qpo', async () => {
  const receipt = fixture.parent_receipts.find(row => same(row, identity))
  if (!receipt || !validateOrchestratorReceipt(receipt, { identity, qpoCommit: receipt.qpo_commit }).ok) throw new Error('FIXTURE_SOURCE: issued QPO receipt rejected')
  const requestedRunDir = join(attemptRoot(outputRoot, identity), 'qpo'); await mkdir(requestedRunDir, { recursive: true }); const qpoRunDir = await realpath(requestedRunDir)
  const manifestPath = join(qpoRunDir, 'spawn.json'); const materialization = await materializeFixtureInputs({ outputRoot, identity, receipt })
  if (!resumeIdentity) return executeBoundary({ qpoRunDir, mode: 'run', identity, lane: materialization.lane, materialization, operation: async () => {
    for (const source of await io.list(`qpo/trial-${identity.trial}/`)) await io.copyOwned(source, join(qpoRunDir, source.split('/').at(-1)))
    const childOutput = join(qpoRunDir, 'fixture-child-output.md'); await writeFile(childOutput, 'fixture child output\n', { flag: 'wx' })
    await writeFile(`${childOutput}.dispatch-receipt.json`, JSON.stringify({ schema_version: 1, runtime: 'codex', agent_id: 'fixture-child', agent_type: 'qa-subcategory-drafter', model: 'gpt-5.6-terra', model_source: 'parent_attested_runtime', dispatched_at: '2026-08-09T00:00:00.000Z', output_path: childOutput }), { flag: 'wx' })
    await adapters.writeFixtureQpoProvenance({ qpoRunDir, identity, receipt, materialization })
    await writeFile(manifestPath, JSON.stringify({ path: manifestPath, qpo_run_dir: qpoRunDir, identity, status: 'pending' }), { flag: 'wx' })
    return { state: 'paused', reason: 'spawn_manifest', receipt, qpo_run_dir: qpoRunDir, spawn_manifests: [manifestPath], materialization, lane: materialization.lane }
  } })
  const workspace = await adapters.createFixtureWorkspace({ io, outputRoot, fixture, identity, receipt })
  try {
    return await executeBoundary({ qpoRunDir, mode: 'resume', identity, lane: materialization.lane, materialization, operation: async () => {
      const invocation = createQpoInvocation({ runQpo: async () => ({ stdout: '' }), realpath, resolveManifest: async path => JSON.parse(await readFile(path, 'utf8')), readPendingManifestRegistry: async () => [{ path: manifestPath, qpo_run_dir: qpoRunDir, identity, status: 'pending' }], relaySpawnManifest: async () => {} })
      const result = await invocation.invoke({ identity, resumeIdentity, generatorRoot: workspace.workspacePath, qpoRunDir, knowledgeDir: workspace.knowledgePath, environment: { JIRA_TOKEN: 'fixture-must-not-use-live' } })
      await io.copyOwned('evidence/generated-outline.md', join(qpoRunDir, 'qa_plan_final.md'))
      await writeFile(join(workspace.knowledgePath, 'fixture-phase7.md'), 'fixture terminal Phase 7 knowledge mutation\n')
      await writeFile(join(qpoRunDir, 'issued-receipt.json'), JSON.stringify({ receipt, measured_plan_generated: false }))
      return { state: 'completed', receipt, invocation: result, workspace, qpo_run_dir: qpoRunDir, measured_plan_generated: false, materialization, lane: materialization.lane }
    } })
  } catch (error) { await adapters.disposeFixtureWorkspace({ workspace, io }); throw error }
})

const createBinder = ({ io, outputRoot, adapters, repoRoot }) => async ({ identity, qpo }) => {
  const discoveryPath = join(qpo.qpo_run_dir, 'discovery.json'); const sources = await adapters.fixtureBindingSources({ io, qpoRunDir: qpo.qpo_run_dir, outputRoot, identity, materialization: qpo.materialization })
  const rawDiscovery = JSON.parse(await readFile(discoveryPath, 'utf8')); await writeFile(discoveryPath, JSON.stringify({ ...rawDiscovery, sources, materialization: qpo.materialization }))
  const binding = createQpoRunBinding({ readCanonicalDiscovery: async () => { const raw = JSON.parse(await readFile(discoveryPath, 'utf8')); const record = { canonical: raw.canonical, terminal: raw.terminal, identity: raw.identity }; const childPath = join(qpo.qpo_run_dir, raw.child_receipts); const diffPath = join(qpo.qpo_run_dir, raw.knowledge_diff); return { complete: raw.complete, candidates: [{ run_id: raw.run_id, run_dir: qpo.qpo_run_dir, canonical: raw.canonical, terminal: raw.terminal }], canonical_run_id: raw.run_id, canonical_run_dir: qpo.qpo_run_dir, task: record, run: record, trace: raw.trace, hook: raw.hook, childReceiptSource: { path: childPath, digest: await io.hashFile(childPath) }, knowledgeDiffSource: { path: diffPath, digest: await io.hashFile(diffPath) } } }, realpath, archiveChildReceiptsNoReplace: ({ source, destination }) => io.fileReceipt(source, destination), archiveKnowledgeDiffNoReplace: ({ source, destination }) => io.fileReceipt(source, destination) })
  const discovery = JSON.parse(await readFile(discoveryPath, 'utf8')); const childCalls = (discovery.child_calls ?? []).map(call => ({ ...call, outputPath: join(qpo.qpo_run_dir, call.output_path), repoRoot })); const childValidation = await validateChildReceipts(childCalls)
  if (!childValidation.ok) throw new Error(`FIXTURE_SOURCE: child receipt validation failed: ${childValidation.failures.join(',')}`)
  let result; let workspaceArchive
  try { result = await binding.bind({ identity, archiveRoot: join(outputRoot, 'qpo-archives') }) } finally { workspaceArchive = await adapters.disposeFixtureWorkspace({ workspace: qpo.workspace, io }) }
  const value = { ...result, hook: discovery.hook, sources, materialization: qpo.materialization, archives: Object.fromEntries(Object.entries(result.archives).map(([name, receipt]) => [name, { ...receipt, identity }])), child_receipt_validation: childValidation, workspace_archive: workspaceArchive }
  const path = join(attemptRoot(outputRoot, identity), 'qpo-binding.json'); await writeFile(path, JSON.stringify(value), { flag: 'wx' })
  return { ...value, issued_receipt: { path, digest: await io.hashFile(path), issued: true } }
}

export const createFixtureQpoServices = ({ io, outputRoot, fixture, adapters, boundaries, repoRoot }) => {
  const runQpo = createRunner({ io, outputRoot, fixture, adapters, boundaries }); const bindQpo = createBinder({ io, outputRoot, adapters, repoRoot })
  const verifyTrial = async ({ identity }) => { try { const root = join(attemptRoot(outputRoot, identity), 'qpo'); const issued = JSON.parse(await readFile(join(root, 'issued-receipt.json'), 'utf8')); const binding = JSON.parse(await readFile(join(dirname(root), 'qpo-binding.json'), 'utf8')); const archiveOk = (await Promise.all(Object.values(binding.archives ?? {}).map(async row => await io.hashFile(row.destination) === row.destination_digest))).every(Boolean); return { ok: issued.measured_plan_generated === false && validateOrchestratorReceipt(issued.receipt, { identity, qpoCommit: issued.receipt.qpo_commit }).ok && binding.ok === true && archiveOk } } catch { return { ok: false } } }
  return Object.freeze({ runQpo, resumeQpo: async args => { if (!same(args.identity, args.resumeIdentity)) throw new Error('FIXTURE_SOURCE: resume identity mismatch'); return runQpo(args) }, bindQpo, verifyTrial })
}
