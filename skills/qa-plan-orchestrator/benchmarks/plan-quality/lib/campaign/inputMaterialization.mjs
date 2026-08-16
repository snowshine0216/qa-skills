import { dirname, join, relative, resolve } from 'node:path'
import { validateFrozenManifest } from '../../../../scripts/lib/frozenEvidence/manifestSchema.mjs'

const SHA = /^[0-9a-f]{64}$/
const canonicalJson = value => `${JSON.stringify(value, null, 2)}\n`
const failure = message => { throw new Error(`CAMPAIGN_RUNTIME: input materialization ${message}`) }
const contained = (root, path) => { const child = relative(root, path); return child !== '' && !child.startsWith('..') && !child.startsWith('/') }
const sourceRows = ({ manifest, manifestPath }) => Object.entries(manifest?.families ?? {}).flatMap(([family, record]) => record?.status === 'frozen'
  ? (record.files ?? []).map(file => ({ family, source: resolve(dirname(manifestPath), file.source_path), relativePath: file.source_path, digest: file.sha256, byteSize: file.byte_size })) : [])
const assertTrustedPath = async ({ fs, trustedRoot, path, label }) => {
  const lexicalRoot = resolve(trustedRoot); const lexicalPath = resolve(path); const relativePath = relative(lexicalRoot, lexicalPath)
  if (lexicalPath !== lexicalRoot && !contained(lexicalRoot, lexicalPath)) failure(`${label} source symlink or escape: ${path}`)
  if ((await fs.lstat(lexicalRoot)).isSymbolicLink()) failure(`${label} source symlink or escape: ${trustedRoot}`)
  let current = lexicalRoot
  for (const part of relativePath.split('/').filter(Boolean)) {
    current = join(current, part)
    if ((await fs.lstat(current)).isSymbolicLink()) failure(`${label} source symlink or escape: ${path}`)
  }
  const [canonicalRoot, canonicalPath] = await Promise.all([fs.realpath(lexicalRoot), fs.realpath(lexicalPath)])
  if (canonicalPath !== canonicalRoot && !contained(canonicalRoot, canonicalPath)) failure(`${label} source symlink or escape: ${path}`)
}
const assertNoFollow = async ({ fs, root, path, label, trustedRoot = root }) => {
  await assertTrustedPath({ fs, trustedRoot, path: root, label })
  await assertTrustedPath({ fs, trustedRoot, path, label })
  const [rootInfo, pathInfo] = await Promise.all([fs.lstat(root), fs.lstat(path)])
  if (rootInfo.isSymbolicLink() || pathInfo.isSymbolicLink() || !pathInfo.isFile()) failure(`${label} source symlink or escape: ${path}`)
}
const readVerified = async ({ fs, hashBytes, path, digest, byteSize, label, sourceRoot, trustedRoot }) => {
  if (sourceRoot) await assertNoFollow({ fs, root: sourceRoot, path, label, trustedRoot })
  const bytes = await fs.readFile(path)
  if (sourceRoot) await assertNoFollow({ fs, root: sourceRoot, path, label, trustedRoot })
  if (hashBytes(bytes) !== digest || (Number.isInteger(byteSize) && bytes.length !== byteSize)) failure(`${label} source drift: ${path}`)
  return bytes
}
const filesBelow = async (fs, root, trustedRoot) => {
  await assertTrustedPath({ fs, trustedRoot, path: root, label: 'knowledge' })
  const rootInfo = await fs.lstat(root)
  if (rootInfo.isSymbolicLink() || !rootInfo.isDirectory()) failure(`knowledge source symlink or escape: ${root}`)
  const walk = async path => (await Promise.all((await fs.readdir(path, { withFileTypes: true })).map(async entry => {
    const child = join(path, entry.name)
    if (entry.isSymbolicLink()) failure(`knowledge source symlink or escape: ${child}`)
    return entry.isDirectory() ? walk(child) : [child]
  }))).flat()
  return walk(root)
}
const treeRows = async ({ fs, hashBytes, root, trustedRoot, destinationRoot, label }) => Promise.all((await filesBelow(fs, root, trustedRoot)).toSorted().map(async source => {
  await assertNoFollow({ fs, root, path: source, label, trustedRoot })
  const bytes = await fs.readFile(source)
  await assertNoFollow({ fs, root, path: source, label, trustedRoot })
  return { family: label, source, sourceRoot: root, trustedRoot, relativePath: relative(root, source), destinationRoot, digest: hashBytes(bytes), byteSize: bytes.length, bytes }
}))
const treeDigest = ({ hashBytes, rows }) => hashBytes(Buffer.concat(rows.toSorted((left, right) => left.relativePath < right.relativePath ? -1 : left.relativePath > right.relativePath ? 1 : 0).flatMap(row => [Buffer.from(row.relativePath), Buffer.from('\0'), Buffer.from(row.bytes), Buffer.from('\0')])))
const lockedKnowledgeRows = async ({ fs, hashBytes, lane, trustedRoot }) => {
  const rows = await treeRows({ fs, hashBytes, root: lane.knowledge_root, trustedRoot, destinationRoot: 'knowledge', label: 'knowledge' })
  if (!SHA.test(lane.knowledge_digest ?? '')) failure('knowledge snapshot digest is invalid')
  if (treeDigest({ hashBytes, rows }) !== lane.knowledge_digest) failure('knowledge snapshot drift')
  return rows
}
const receipt = ({ identity, approvedInputs, approvedManifestPath, approvedManifestDigest, manifestPath, files }) => ({ schema_version: 1, issuer: 'plan-quality-input-materializer', status: 'issued', no_replace: true, identity, approved_lock: { path: approvedInputs.lockPath, digest: approvedInputs.lockDigest }, approved_manifest: { path: approvedManifestPath, digest: approvedManifestDigest }, derived_manifest: { path: manifestPath }, files })

export const createInputMaterializer = ({ fs, publisher, hashBytes, resolveTrackedPath, allowLegacyFixture = false }) => {
  if (!fs || !['readFile', 'writeFile', 'mkdir', 'lstat', 'realpath'].every(name => typeof fs[name] === 'function') || typeof publisher?.publish !== 'function' || typeof hashBytes !== 'function') throw new Error('CAMPAIGN_RUNTIME: input materializer requires filesystem, publisher, and digest boundaries')
  const materialize = async ({ approvedInputs, identity, attemptRoot, validatedOrchestratorReceipt }) => {
    const lane = approvedInputs?.lane
    const v2 = approvedInputs?.lock?.schema_version === 2
    if (!v2 && !allowLegacyFixture) failure('requires a schema v2 portable corpus lock')
    if (v2 && typeof resolveTrackedPath !== 'function') failure('requires a tracked corpus coordinate resolver')
    const approvedManifestPath = v2
      ? await resolveTrackedPath({ lock: approvedInputs.lock, path: lane?.manifest_coordinate ?? lane?.manifest_path })
      : lane?.manifest_path
    if (v2 && lane?.manifest_path !== approvedManifestPath) failure('resolved manifest coordinate differs from tracked corpus')
    if (!approvedInputs?.lockDigest || !SHA.test(approvedInputs.lockDigest) || typeof approvedManifestPath !== 'string' || typeof attemptRoot !== 'string') failure('requires approved lock, manifest, and attempt coordinates')
    const approvedManifestBytes = await fs.readFile(approvedManifestPath); const approvedManifestDigest = hashBytes(approvedManifestBytes)
    if (approvedManifestDigest !== lane.manifest_digest) failure('approved manifest drift')
    let manifest
    try { manifest = JSON.parse(Buffer.from(approvedManifestBytes).toString('utf8')) } catch { failure('approved manifest is not valid JSON') }
    if (manifest?.schema_version !== 1) {
      if (v2 || manifest?.schema_version !== undefined) failure('approved manifest schema version must be 1')
    } else {
      const schema = validateFrozenManifest({ ...manifest, manifest_path: approvedManifestPath }, { manifestPath: approvedManifestPath })
      if (schema.ok !== true) failure(`approved manifest schema is invalid: ${schema.failures.join('; ')}`)
    }
    if (manifest?.feature_id !== identity?.case_id || manifest?.lane !== identity?.lane || manifest?.trial !== identity?.trial) failure('approved manifest identity is foreign')
    const snapshotRoot = join(attemptRoot, 'approved-inputs'); const rows = sourceRows({ manifest, manifestPath: approvedManifestPath }).map(row => ({ ...row, sourceRoot: dirname(approvedManifestPath) }))
    if (rows.some(row => !SHA.test(row.digest ?? '') || !contained(dirname(approvedManifestPath), row.source) || !contained(snapshotRoot, join(snapshotRoot, row.relativePath)))) failure('approved manifest contains an unsafe source coordinate')
    const protectedRows = []
    if (validatedOrchestratorReceipt) {
      const validated = validatedOrchestratorReceipt
      if (typeof validated.path !== 'string' || !Buffer.isBuffer(validated.bytes) || !SHA.test(validated.digest ?? '') || hashBytes(validated.bytes) !== validated.digest) failure('validated orchestrator receipt is invalid')
      protectedRows.push({ family: 'orchestrator_receipt', source: validated.path, sourceRoot: dirname(validated.path), relativePath: 'orchestrator-receipt.json', digest: validated.digest, byteSize: validated.bytes.length })
    }
    if (typeof lane.knowledge_root === 'string') {
      const trustedRoot = v2
        ? await resolveTrackedPath({ lock: approvedInputs.lock, path: approvedInputs.lock?.frozen_root })
        : approvedInputs.lock?.frozen_root
      if (typeof trustedRoot !== 'string') failure('knowledge source has no trusted frozen root')
      // This is intentionally after the runtime lane check: it closes the
      // validation-to-materialization window before any protected copy can publish.
      protectedRows.push(...await lockedKnowledgeRows({ fs, hashBytes, lane, trustedRoot }))
    }
    const copied = []
    for (const row of [...rows, ...protectedRows]) {
      const bytes = await readVerified({ fs, hashBytes, path: row.source, digest: row.digest, byteSize: row.byteSize, label: row.family, sourceRoot: row.sourceRoot, ...(row.trustedRoot ? { trustedRoot: row.trustedRoot } : {}) })
      const destination = join(snapshotRoot, row.destinationRoot ?? '', row.relativePath)
      await publisher.publish({ destination, receiptPath: `${destination}.receipt.json`, expectedBytes: bytes, receipt: { destination, destination_digest: row.digest, identity, no_replace: true } })
      await readVerified({ fs, hashBytes, path: destination, digest: row.digest, byteSize: row.byteSize, label: row.family })
      await readVerified({ fs, hashBytes, path: row.source, digest: row.digest, byteSize: row.byteSize, label: row.family })
      const copiedRow = { original: { path: row.source, digest: row.digest }, materialized: { path: destination, digest: row.digest } }
      copied.push(copiedRow)
    }
    const manifestPath = join(snapshotRoot, 'manifest.json'); const receiptPath = join(snapshotRoot, 'materialization.receipt.json')
    const orchestratorReceiptPath = protectedRows.find(row => row.family === 'orchestrator_receipt') ? join(snapshotRoot, 'orchestrator-receipt.json') : undefined
    const knowledgeRoot = protectedRows.some(row => row.family === 'knowledge') ? join(snapshotRoot, 'knowledge') : undefined
    const materializationReceipt = receipt({ identity, approvedInputs, approvedManifestPath, approvedManifestDigest, manifestPath, files: copied })
    const receiptBytes = Buffer.from(canonicalJson(materializationReceipt)); const receiptDigest = hashBytes(receiptBytes)
    const derived = { ...manifest, manifest_path: manifestPath, source_root: snapshotRoot, ...(orchestratorReceiptPath ? { orchestrator_receipt_path: orchestratorReceiptPath } : {}), ...(knowledgeRoot ? { knowledge_root: knowledgeRoot } : {}), approved_manifest_path: approvedManifestPath, approved_manifest_digest: approvedManifestDigest, materialization_receipt: receiptPath, materialization_receipt_digest: receiptDigest }
    const manifestBytes = Buffer.from(canonicalJson(derived)); const manifestDigest = hashBytes(manifestBytes)
    await publisher.publish({ destination: manifestPath, receiptPath: `${manifestPath}.receipt.json`, expectedBytes: manifestBytes, receipt: { destination: manifestPath, destination_digest: manifestDigest, identity, no_replace: true } })
    await publisher.publish({ destination: receiptPath, receiptPath: `${receiptPath}.publication.json`, expectedBytes: receiptBytes, receipt: { destination: receiptPath, destination_digest: receiptDigest, identity, no_replace: true } })
    return Object.freeze({ approvedManifestPath, manifestPath, manifestDigest, approvedManifestDigest, receiptPath, receiptDigest, snapshotRoot, ...(orchestratorReceiptPath ? { orchestratorReceiptPath } : {}), ...(knowledgeRoot ? { knowledgeRoot } : {}) })
  }
  return Object.freeze({ materialize })
}
