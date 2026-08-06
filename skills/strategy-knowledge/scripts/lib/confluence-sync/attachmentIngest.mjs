import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { convertXMindToMarkdown } from '../../../../../lib/xmind/convert.mjs'
import { runWorkerPool } from './workerPool.mjs'
import { atomicWriteJson } from './writeCoordinator.mjs'
import { classifyAttachment, sanitizeAttachmentTitle } from './attachmentClassifier.mjs'
import { resolveSourceCorruptWaiver } from './sourceCorruptWaiver.mjs'

const readJsonIfPresent = async path => existsSync(path) ? JSON.parse(await readFile(path, 'utf8')) : null
const rejectionCodes = new Set([
  'malformed', 'encrypted', 'too-large', 'declared-too-large', 'too-many-entries',
  'too-many-segments', 'traversal', 'nested-archive', 'symlink', 'missing-content',
])

const versionDir = (root, page, attachment) => join(
  root, 'pages', String(page.page_id), 'attachments', String(attachment.attachment_id),
  'versions', String(attachment.attachment_version),
)

const baseRecord = (page, attachment, classification) => ({
  schema_version: 1,
  artifact_id: attachment.artifact_id,
  page_id: String(page.page_id),
  attachment_id: String(attachment.attachment_id),
  attachment_version: attachment.attachment_version,
  title: sanitizeAttachmentTitle(attachment.title, {
    attachmentId: attachment.attachment_id,
    mediaType: attachment.media_type,
  }),
  kind: classification.kind,
  reason: classification.reason,
  hashes: { source_sha256: attachment.content_sha256 },
})

const unsupportedRecord = (base, kind) => ({
  ...base,
  status: 'unsupported',
  reason: `${kind} attachments are inventoried but not converted`,
  failure_code: 'unsupported-kind',
  release_gate_impact: false,
})

const repairedRecord = (base, repair) => ({
  ...base, status: 'converted', reason: 'approved derived repair', failure_code: null,
  release_gate_impact: false, gate_resolution: 'repaired', repair,
})

const waivedRecord = (record, waiver) => ({
  ...record, release_gate_impact: false, gate_resolution: 'approved-waiver', waiver,
})

const legacyAttachmentArtifactId = artifactId => {
  const match = /^([^:]+):[^:]+:attachment:([^@]+)@v(.+)$/.exec(artifactId)
  return match ? `${match[1]}:attachment:${match[2]}@v${match[3]}` : null
}

const resolveAttachmentWaiver = (waivers, attachment) => waivers.find(candidate => (
  resolveSourceCorruptWaiver(candidate, {
    artifactId: attachment.artifact_id,
    sourceSha256: attachment.content_sha256,
  }) || resolveSourceCorruptWaiver(candidate, {
    artifactId: legacyAttachmentArtifactId(attachment.artifact_id) ?? attachment.artifact_id,
    sourceSha256: attachment.content_sha256,
  })
))

const recordForConversion = (base, conversion, mirrorRoot, outputPath, waiver) => {
  if (conversion.status === 'usable') return {
    ...base,
    status: 'converted',
    reason: `converted with ${conversion.parser}`,
    failure_code: null,
    hashes: { ...base.hashes, derived_sha256: conversion.sha256 },
    parser: conversion.parser,
    output_path: relative(mirrorRoot, outputPath),
    release_gate_impact: false,
  }
  const failureCode = conversion.error?.code ?? 'conversion-error'
  return {
    ...base,
    status: rejectionCodes.has(failureCode) ? 'rejected' : 'failed',
    reason: conversion.error?.message ?? 'XMind conversion failed',
    failure_code: failureCode,
    release_gate_impact: !waiver,
    ...(waiver ? { gate_resolution: 'approved-waiver', waiver } : {}),
  }
}

async function ingestXMind({ mirrorRoot, page, attachment, base, limits, waivers }) {
  const targetDir = versionDir(mirrorRoot, page, attachment)
  const ingestPath = join(targetDir, 'ingest.json')
  const outputPath = join(targetDir, 'derived', 'xmindmark.md')
  const [existing, repair] = await Promise.all([
    readJsonIfPresent(ingestPath),
    readJsonIfPresent(join(targetDir, 'derived', 'repair', 'repair.json')),
  ])
  if (repair?.status === 'repaired' && repair.original_source_sha256 === attachment.content_sha256) {
    const record = repairedRecord(base, repair)
    await atomicWriteJson(ingestPath, record)
    return record
  }
  const waiver = resolveAttachmentWaiver(waivers, attachment)
  if (existing?.hashes?.source_sha256 === attachment.content_sha256) {
    if (existing.status === 'converted' && existsSync(outputPath)) return existing
    if (existing.status !== 'converted' && waiver) {
      const record = waivedRecord(existing, waiver)
      await atomicWriteJson(ingestPath, record)
      return record
    }
    if (existing.status !== 'converted') return existing
  }
  const inputPath = join(mirrorRoot, attachment.blob_path)
  const conversion = await convertXMindToMarkdown({ inputPath, outputPath, limits })
  const record = recordForConversion(base, conversion, mirrorRoot, outputPath, waiver)
  await atomicWriteJson(ingestPath, record)
  return record
}

async function ingestOne({ mirrorRoot, page, attachment, limits, waivers }) {
  const classification = classifyAttachment(attachment)
  const base = baseRecord(page, attachment, classification)
  const target = join(versionDir(mirrorRoot, page, attachment), 'ingest.json')
  if (classification.kind !== 'xmind') {
    const record = unsupportedRecord(base, classification.kind)
    await atomicWriteJson(target, record)
    return record
  }
  return ingestXMind({ mirrorRoot, page, attachment, base, limits, waivers })
}

const absentRecord = (sourceId, page) => ({
  schema_version: 1,
  artifact_id: `${sourceId}:page:${page.page_id}:attachments`,
  page_id: String(page.page_id),
  status: 'absent',
  kind: 'none',
  reason: 'page has no attachments',
  failure_code: null,
  hashes: {},
  release_gate_impact: false,
})

const unmirroredRecord = (sourceId, page, attachment) => ({
  schema_version: 1,
  artifact_id: attachment.artifact_id
    ?? `${sourceId}:attachment:${attachment.attachment_id ?? 'unknown'}@unmirrored`,
  page_id: String(page.page_id),
  attachment_id: String(attachment.attachment_id ?? 'unknown'),
  status: 'failed',
  kind: 'other',
  reason: attachment.error ?? 'source attachment was not mirrored',
  failure_code: 'source-mirror-failed',
  hashes: {},
  release_gate_impact: false,
})

const countRecords = records => ({
  total: records.filter(record => !['absent'].includes(record.status)).length,
  eligible_xmind: records.filter(record => record.kind === 'xmind').length,
  converted: records.filter(record => record.status === 'converted' && record.gate_resolution !== 'repaired').length,
  repaired: records.filter(record => record.gate_resolution === 'repaired').length,
  waived: records.filter(record => record.gate_resolution === 'approved-waiver').length,
  unsupported: records.filter(record => record.status === 'unsupported').length,
  rejected: records.filter(record => record.status === 'rejected').length,
  failed: records.filter(record => record.status === 'failed').length,
  absent_pages: records.filter(record => record.status === 'absent').length,
  unresolved_xmind: records.filter(record => record.kind === 'xmind' && record.release_gate_impact).length,
})

export async function ingestReleaseAttachments({ mirrorRoot, manifest, workerLimit = 2, limits, waivers = [] }) {
  const attachmentRows = manifest.pages.flatMap(page => page.attachments.map(attachment => ({ page, attachment })))
  const items = attachmentRows.filter(item => item.attachment.artifact_id && item.attachment.blob_path)
  const pool = await runWorkerPool(items, {
    limit: workerLimit,
    keyOf: result => result.artifact_id,
    worker: item => ingestOne({ mirrorRoot, ...item, limits, waivers }),
  })
  const absent = manifest.pages.filter(page => page.attachments.length === 0)
    .map(page => absentRecord(manifest.source_id, page))
  const unmirrored = attachmentRows.filter(item => !item.attachment.artifact_id || !item.attachment.blob_path)
    .map(item => unmirroredRecord(manifest.source_id, item.page, item.attachment))
  const records = [...pool.results, ...absent, ...unmirrored]
    .sort((left, right) => left.artifact_id.localeCompare(right.artifact_id))
  return { records, counts: countRecords(records), max_concurrency: pool.max_concurrency }
}
