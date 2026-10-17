import { lstat } from 'node:fs/promises'
import { basename, join, relative, resolve } from 'node:path'
import { verifySpineCoverageReceipt } from '../spineEvidence/spineCoverageReceipt.mjs'
import { freezeBuffer, loadReceiptAuthority } from './evidenceBuffers.mjs'
import { confinedPath, digest, jsonBytes } from './io.mjs'
import { readJsonRootRelative, readRootRelative } from './safeRootRead.mjs'

async function verifiedSnapshot(sourceRunDir) {
  const loaded = await readJsonRootRelative(sourceRunDir, 'source_snapshot.json', 'source snapshot')
  const snapshot = loaded.value
  if (snapshot?.schema_version !== '1.0.0' || !snapshot.feature_id || !Array.isArray(snapshot.files)) {
    throw new Error('SOURCE_SNAPSHOT_INVALID')
  }
  const rows = []
  for (const file of snapshot.files) {
    const source = confinedPath(join(sourceRunDir, 'sources'), file.path, 'snapshot source path')
    const bytes = await readRootRelative(join(sourceRunDir, 'sources'), file.path, `snapshot source ${file.path}`)
    if (bytes.length !== file.bytes || digest(bytes) !== file.sha256) {
      throw new Error(`SOURCE_HASH_MISMATCH: ${file.path}`)
    }
    rows.push({ file, source, bytes })
  }
  return { ...loaded, snapshot, rows }
}

export async function copyVerifiedSourceSnapshot({ sourceRunDir, outputDir, hooks = {} }) {
  const loaded = await verifiedSnapshot(sourceRunDir)
  await hooks.afterSourceVerification?.(loaded)
  for (const row of loaded.rows) {
    await freezeBuffer(outputDir, `sources/${row.file.path}`, row.bytes, 'snapshot destination')
  }
  await freezeBuffer(outputDir, 'control/source_snapshot.json', loaded.bytes, 'source snapshot destination')
  return { snapshot: loaded.snapshot, snapshotSha256: digest(loaded.bytes) }
}

async function copyReceiptChain(args) {
  const loaded = await loadReceiptAuthority(args)
  const declaredSpine = loaded.receipt.dependencies.find(({ role }) => role === 'spine')
  const declaredPath = declaredSpine && confinedPath(loaded.packetRoot, declaredSpine.path, 'spine dependency')
  if (!declaredPath || resolve(declaredPath) !== resolve(args.spineFile)) throw new Error('SPINE_FILE_NOT_RECEIPT_AUTHORITY')
  await args.hooks?.afterReceiptVerification?.(loaded)
  const authorityRoot = join(args.outputDir, 'authority', 'spine-packet')
  for (const item of loaded.dependencies) {
    await freezeBuffer(args.outputDir, `authority/spine-packet/${item.row.path}`, item.bytes, `authority destination ${item.row.role}`)
  }
  for (const item of loaded.sources) {
    confinedPath(authorityRoot,item.source.path,`source ${item.source.source_id}`)
    if (digest(item.bytes)!==item.source.sha256) throw new Error(`SPINE_RECEIPT_INVALID: buffered source hash mismatch: ${item.source.source_id}`)
    await freezeBuffer(args.outputDir,`authority/spine-packet/${item.source.path}`,item.bytes,`authority source ${item.source.source_id}`)
  }
  const copiedCheck=await verifySpineCoverageReceipt({receipt:loaded.receipt,packetRoot:authorityRoot,expectedFeatureId:args.expectedFeatureId})
  if (!copiedCheck.ok) throw new Error(`SPINE_RECEIPT_INVALID: ${copiedCheck.failures.join('; ')}`)
  const receiptCopy = join(authorityRoot, 'context', 'spine_coverage_receipt.json')
  await freezeBuffer(args.outputDir, 'authority/spine-packet/context/spine_coverage_receipt.json', loaded.receiptBytes, 'receipt destination')
  return { ...loaded, receiptPath: receiptCopy, authorityRoot, sourcePacketRoot: loaded.packetRoot,
    spinePath: confinedPath(authorityRoot, declaredSpine.path) }
}

async function copyOptional(sourceRunDir, outputDir, rel) {
  const source = join(sourceRunDir, rel)
  const stat = await lstat(source).catch((error) => error?.code === 'ENOENT' ? null : Promise.reject(error))
  if (!stat) return null
  const bytes = await readRootRelative(sourceRunDir, rel, rel)
  const value = rel.endsWith('.json') ? JSON.parse(bytes.toString('utf8')) : null
  const copied = await freezeBuffer(outputDir, `authority/${rel}`, bytes, rel)
  return { role: rel, path: relative(outputDir, copied.path), sha256: copied.sha256, value }
}

export async function freezeReviewInputs(args) {
  const copied = await copyVerifiedSourceSnapshot(args)
  const chain = await copyReceiptChain({ ...args, expectedFeatureId: copied.snapshot.feature_id })
  if (chain.receipt.feature_id !== copied.snapshot.feature_id) throw new Error('FEATURE_ID_CONFLICT')
  const optionals = (await Promise.all([
    'clarification/candidate_claims.json', 'clarification/decisions.json',
    `context/github_traceability_${copied.snapshot.feature_id}.md`,
    `context/design_contracts_${copied.snapshot.feature_id}.md`,
  ].map((rel) => copyOptional(args.sourceRunDir, args.outputDir, rel)))).filter(Boolean)
  const decisions = optionals.find(({ role }) => role === 'clarification/decisions.json')
  const receiptDecisions = chain.receipt.dependencies.find(({ role }) => role === 'raw_decisions')
  if (decisions && receiptDecisions && decisions.sha256 !== receiptDecisions.sha256) throw new Error('DECISION_AUTHORITY_CONFLICT')
  if (decisions) {
    const expectedSnapshot = digest(jsonBytes({ presence: 'present', decisions: decisions.value }))
    if (chain.receipt.decisions_sha256 !== expectedSnapshot) throw new Error('DECISION_AUTHORITY_CONFLICT')
  }
  const supplemental = await copySupplementalSources(args.outputDir, copied.snapshot, chain)
  const familyIds = [...new Set([...copied.snapshot.families.map(({ id }) => id), ...supplemental.map(({ family }) => family)])]
  const effectiveSnapshot = { ...copied.snapshot, families: familyIds.map((id) => ({ id, files: [
    ...(copied.snapshot.families.find((row) => row.id === id)?.files ?? []), ...supplemental.filter(({ family }) => family === id).map(({ path }) => path),
  ] })), files: [...copied.snapshot.files, ...supplemental] }
  return { ...copied, ...chain, optionals, effectiveSnapshot }
}

async function copySupplementalSources(outputDir, snapshot, chain) {
  const known = new Set(snapshot.files.map(({ sha256 }) => sha256))
  const additions = []
  for (const source of chain.sourceManifest?.sources ?? []) {
    if (known.has(source.sha256)) continue
    const id = String(source.source_id).replace(/[^a-zA-Z0-9._-]/g, '_')
    const path = `supplemental/${id}/${basename(source.path)}`
    const verified = chain.sources.find((item) => item.source.source_id === source.source_id)
    if (!verified) throw new Error(`SPINE_RECEIPT_INVALID: missing buffered source ${source.source_id}`)
    const copied = await freezeBuffer(join(outputDir, 'sources'), path, verified.bytes, `supplemental ${source.source_id}`)
    additions.push({ path, family: source.source_family, bytes: copied.bytes.length, sha256: copied.sha256,
      source_id: source.source_id, provenance: 'accepted-spine-source-manifest' })
  }
  return additions
}

export async function verifyFrozenFiles(outputDir, manifest) {
  const failures = []
  for (const row of manifest?.frozen_files ?? []) {
    try {
      confinedPath(outputDir, row.path, 'frozen input')
      if (digest(await readRootRelative(outputDir, row.path, row.role)) !== row.sha256) failures.push(`FROZEN_INPUT_DRIFT: ${row.role}`)
    } catch (error) { failures.push(`FROZEN_INPUT_DRIFT: ${row.role} (${error.message})`) }
  }
  const receipt = await readJsonRootRelative(outputDir, manifest.spine_receipt.path, 'copied spine receipt').catch((error) => ({ error }))
  if (receipt.error) failures.push(`SPINE_RECEIPT_INVALID: ${receipt.error.message}`)
  else {
    const check = await verifySpineCoverageReceipt({ receipt: receipt.value, packetRoot: join(outputDir, manifest.spine_receipt.packet_root), expectedFeatureId: manifest.feature_id })
    failures.push(...check.failures.map((failure) => `SPINE_RECEIPT_INVALID: ${failure}`))
  }
  return { ok: failures.length === 0, failures }
}

export const reviewArtifactName = (path) => basename(path)
