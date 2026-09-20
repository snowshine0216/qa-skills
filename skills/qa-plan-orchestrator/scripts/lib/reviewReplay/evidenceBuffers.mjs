import { lstat, mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { verifySpineCoverageReceipt } from '../spineEvidence/spineCoverageReceipt.mjs'
import { installImmutableFile } from './atomicArchiveFile.mjs'
import { confinedPath, digest } from './io.mjs'
import { readJsonRootRelative, readRootRelative } from './safeRootRead.mjs'

async function safeDirectory(path) {
  let entry = await lstat(path).catch((error) => error?.code === 'ENOENT' ? null : Promise.reject(error))
  if (!entry) {
    try { await mkdir(path) } catch (error) { if (error?.code !== 'EEXIST') throw error }
    entry = await lstat(path)
  }
  if (!entry.isDirectory() || entry.isSymbolicLink()) throw new Error(`EVIDENCE_DESTINATION_UNSAFE: ${path}`)
  return path
}

async function safeParents(root, target) {
  await safeDirectory(root)
  const delta = relative(resolve(root), dirname(resolve(target)))
  let current = resolve(root)
  for (const segment of delta.split('/').filter(Boolean)) {
    if (segment === '..') throw new Error('EVIDENCE_DESTINATION_ESCAPES_ROOT')
    current = await safeDirectory(join(current, segment))
  }
}

export async function freezeBuffer(root, rel, bytes, label = rel) {
  const target = confinedPath(root, rel, label)
  await safeParents(resolve(root), target)
  await installImmutableFile({ target, bytes, label })
  return { path: target, bytes, sha256: digest(bytes) }
}

function parseJson(bytes, label) {
  try { return JSON.parse(bytes.toString('utf8')) } catch (error) {
    throw new Error(`${label} is malformed JSON: ${error.message}`)
  }
}

async function dependencyBuffers(packetRoot, receipt) {
  return Promise.all((receipt.dependencies ?? []).map(async (row) => {
    const path = confinedPath(packetRoot, row.path, `spine dependency ${row.role}`)
    const bytes = await readRootRelative(packetRoot, row.path, `spine dependency ${row.role}`)
    if (digest(bytes) !== row.sha256) throw new Error(`SPINE_RECEIPT_INVALID: dependency hash mismatch: ${row.role}`)
    return { row, path, bytes }
  }))
}

async function sourceBuffers(packetRoot, dependencies) {
  const manifestRow = dependencies.find(({ row }) => row.role === 'source_manifest')
  if (!manifestRow) return { manifest: null, sources: [] }
  const manifest = parseJson(manifestRow.bytes, 'source manifest')
  const sources = await Promise.all((manifest.sources ?? []).map(async (source) => {
    const path = confinedPath(packetRoot, source.path, `source ${source.source_id}`)
    const bytes = await readRootRelative(packetRoot, source.path, `source ${source.source_id}`)
    if (digest(bytes) !== source.sha256) throw new Error(`SPINE_RECEIPT_INVALID: source hash mismatch: ${source.source_id}`)
    return { source, path, bytes }
  }))
  return { manifest, sources }
}

async function verifyBufferedAuthority({ receipt, dependencies, sources, expectedFeatureId }) {
  const root = await mkdtemp(join(tmpdir(), 'qpo-receipt-buffer-'))
  try {
    for (const item of dependencies) await freezeBuffer(root, item.row.path, item.bytes, item.row.role)
    for (const item of sources) await freezeBuffer(root, item.source.path, item.bytes, item.source.source_id)
    return await verifySpineCoverageReceipt({ receipt, packetRoot: root, expectedFeatureId })
  } finally { await rm(root, { recursive: true, force: true }) }
}

export async function loadReceiptAuthority({ spinePacketRoot, spineReceipt, expectedFeatureId }) {
  const packetRoot = resolve(spinePacketRoot)
  const receiptPath = resolve(spineReceipt)
  const receiptRel = relative(packetRoot, receiptPath)
  if (receiptRel.startsWith('..')) throw new Error('SPINE_RECEIPT_OUTSIDE_PACKET')
  const loaded = await readJsonRootRelative(packetRoot, receiptRel, 'spine receipt')
  const dependencies = await dependencyBuffers(packetRoot, loaded.value)
  const sourceAuthority = await sourceBuffers(packetRoot, dependencies)
  const checked = await verifyBufferedAuthority({ receipt: loaded.value, dependencies,
    sources: sourceAuthority.sources, expectedFeatureId })
  if (!checked.ok) throw new Error(`SPINE_RECEIPT_INVALID: ${checked.failures.join('; ')}`)
  return { receipt: loaded.value, receiptBytes: loaded.bytes, receiptPath, packetRoot, dependencies,
    sourceManifest: sourceAuthority.manifest, sources: sourceAuthority.sources }
}
