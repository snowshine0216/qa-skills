// Per-candidate hydration: page body + XMind attachment download/convert
// (spec §6, plan Task 11b). I/O edge — every remote call goes through
// injected `deps` (read-client fns + convertXMindToMarkdown); this module
// re-hashes every written file from disk so artifact rows always reflect
// what actually landed in `generationDir`, regardless of what a given
// `deps` implementation happens to report.
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DEFAULT_XMIND_LIMITS } from './xmindArchive.mjs'

const ATTACHMENT_PAGE_LIMIT = 50

function slugifyAttachmentName(title) {
  const base = String(title || 'attachment').replace(/\.[^./]+$/, '')
  return base.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'attachment'
}

function pageMdPath(generationDir, pageId) {
  return join(generationDir, `${pageId}.page.md`)
}

function xmindBinaryPath(generationDir, pageId, attachmentId, slug) {
  return join(generationDir, `${pageId}__${attachmentId}__${slug}.xmind`)
}

function xmindMdPath(generationDir, pageId, attachmentId, slug) {
  return join(generationDir, `${pageId}__${attachmentId}__${slug}.xmind.md`)
}

async function toArtifactRow({ kind, pageId, attachmentId, attachmentVersion, originalFilename, mediaType, path, status }) {
  const content = await readFile(path)
  const row = {
    kind,
    page_id: pageId,
    path,
    byte_size: content.length,
    sha256: createHash('sha256').update(content).digest('hex'),
    status,
  }
  if (attachmentId !== undefined) row.attachment_id = attachmentId
  if (attachmentVersion !== undefined) row.attachment_version = attachmentVersion
  if (originalFilename !== undefined) row.original_filename = originalFilename
  if (mediaType !== undefined) row.media_type = mediaType
  return row
}

function isXmindAttachment(attachment) {
  return /\.xmind$/i.test(attachment.title || '')
}

async function paginateAll(fetchFn, baseArgs) {
  const rows = []
  let start = 0
  for (;;) {
    const page = await fetchFn({ ...baseArgs, start })
    rows.push(...page.rows)
    if (page.nextStart == null) break
    start = page.nextStart
  }
  return rows
}

function hydrationFailure({ pageId, attachmentId, code, message, retryable }) {
  return { stage: 'hydration', code, message, page_id: pageId, attachment_id: attachmentId, retryable }
}

async function hydratePageBody({ candidate, generationDir, deps }) {
  const pageId = candidate.page_id
  try {
    const outputPath = pageMdPath(generationDir, pageId)
    const exported = await deps.exportPageMarkdown({ pageId, outputPath })
    const artifact = await toArtifactRow({ kind: 'page-md', pageId, path: exported.outputPath, status: 'usable' })
    const page = { page_id: pageId, title: exported.title ?? candidate.title }
    return { page, artifact, failure: null }
  } catch (err) {
    return {
      page: null,
      artifact: null,
      failure: hydrationFailure({ pageId, code: 'page-export-failed', message: err?.message || String(err), retryable: true }),
    }
  }
}

async function hydrateAttachment({ pageId, attachment, generationDir, limits, deps }) {
  const maxBytes = limits?.maxCompressedBytes ?? DEFAULT_XMIND_LIMITS.maxCompressedBytes
  const slug = slugifyAttachmentName(attachment.title)

  if (attachment.fileSize != null && attachment.fileSize > maxBytes) {
    return {
      artifacts: [],
      failure: hydrationFailure({
        pageId,
        attachmentId: attachment.id,
        code: 'attachment-too-large',
        message: `declared size ${attachment.fileSize} exceeds limit ${maxBytes}`,
        retryable: false,
      }),
    }
  }

  const binaryPath = xmindBinaryPath(generationDir, pageId, attachment.id, slug)
  let downloaded
  try {
    downloaded = await deps.downloadAttachment({ pageId, attachment, outputPath: binaryPath, maxBytes })
  } catch (err) {
    return {
      artifacts: [],
      failure: hydrationFailure({
        pageId,
        attachmentId: attachment.id,
        code: 'attachment-download-failed',
        message: err?.message || String(err),
        retryable: true,
      }),
    }
  }

  const binaryArtifact = await toArtifactRow({
    kind: 'xmind-binary',
    pageId,
    attachmentId: attachment.id,
    attachmentVersion: attachment.version,
    originalFilename: attachment.title,
    mediaType: attachment.mediaType,
    path: downloaded.outputPath,
    status: 'retained-binary',
  })

  const mdPath = xmindMdPath(generationDir, pageId, attachment.id, slug)
  const conversion = await deps.convertXMindToMarkdown({ inputPath: downloaded.outputPath, outputPath: mdPath, limits })

  if (conversion.status !== 'usable') {
    return {
      artifacts: [binaryArtifact],
      failure: hydrationFailure({
        pageId,
        attachmentId: attachment.id,
        code: conversion.error?.code || 'conversion-failed',
        message: conversion.error?.message || 'XMind conversion failed',
        retryable: false,
      }),
    }
  }

  const mdArtifact = await toArtifactRow({
    kind: 'xmind-md',
    pageId,
    attachmentId: attachment.id,
    attachmentVersion: attachment.version,
    originalFilename: attachment.title,
    mediaType: attachment.mediaType,
    path: conversion.outputPath,
    status: 'usable',
  })

  return { artifacts: [binaryArtifact, mdArtifact], failure: null }
}

export async function hydrateSiblingCandidate({ candidate, source, generationDir, limits, deps }) {
  const pageId = candidate.page_id
  const artifacts = []
  const failures = []

  const pageResult = await hydratePageBody({ candidate, generationDir, deps })
  let page = null
  if (pageResult.artifact) {
    artifacts.push(pageResult.artifact)
    page = { ...pageResult.page, source }
  }
  if (pageResult.failure) failures.push(pageResult.failure)

  let attachmentRows = []
  try {
    attachmentRows = await paginateAll(deps.listAttachments, { pageId, limit: ATTACHMENT_PAGE_LIMIT })
  } catch (err) {
    failures.push(hydrationFailure({ pageId, code: 'attachment-list-failed', message: err?.message || String(err), retryable: true }))
  }

  const xmindAttachments = attachmentRows.filter(isXmindAttachment)
  for (const attachment of xmindAttachments) {
    const outcome = await hydrateAttachment({ pageId, attachment, generationDir, limits, deps })
    artifacts.push(...outcome.artifacts)
    if (outcome.failure) failures.push(outcome.failure)
  }

  return { page, artifacts, failures, degraded: failures.length > 0 }
}
