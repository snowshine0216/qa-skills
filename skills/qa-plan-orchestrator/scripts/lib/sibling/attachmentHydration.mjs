// XMind attachment hydration: size-limit enforcement, binary download, and
// markdown conversion for one sibling-candidate attachment (spec §6, plan
// Task 11b). Split out of hydrate.mjs (page-body hydration + orchestration),
// which composes hydrateAttachment for every XMind attachment on a candidate
// page. I/O edge — every remote call goes through injected `deps`; this
// module re-hashes every written file from disk (toArtifactRow) so artifact
// rows always reflect what actually landed on disk, regardless of what a
// given `deps` implementation happens to report.
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { DEFAULT_XMIND_LIMITS } from '../../../../../lib/xmind/archive.mjs'

function slugifyAttachmentName(title) {
  const base = String(title || 'attachment').replace(/\.[^./]+$/, '')
  return base.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'attachment'
}

function xmindBinaryPath(generationDir, pageId, attachmentId, slug) {
  return join(generationDir, `${pageId}__${attachmentId}__${slug}.xmind`)
}

function xmindMdPath(generationDir, pageId, attachmentId, slug) {
  return join(generationDir, `${pageId}__${attachmentId}__${slug}.xmind.md`)
}

export async function toArtifactRow({ kind, pageId, attachmentId, attachmentVersion, originalFilename, mediaType, path, status }) {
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

export function hydrationFailure({ pageId, attachmentId, code, message, retryable }) {
  return { stage: 'hydration', code, message, page_id: pageId, attachment_id: attachmentId, retryable }
}

// Size-check + download + binary-artifact row. Returns { ok: true, downloaded,
// binaryArtifact } on success, or { ok: false, artifacts: [], failure } on a
// too-large declared size or a failed download — both terminal for the
// attachment (no conversion attempted).
async function downloadAttachmentBinary({ pageId, attachment, generationDir, slug, maxBytes, deps }) {
  if (attachment.fileSize != null && attachment.fileSize > maxBytes) {
    return {
      ok: false,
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
      ok: false,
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

  return { ok: true, downloaded, binaryArtifact }
}

// Converts the already-downloaded binary to markdown and builds the md
// artifact row. The binary artifact rides along in the return either way —
// a failed conversion still keeps the retained binary as evidence.
async function convertDownloadedAttachment({ pageId, attachment, generationDir, slug, limits, downloadOutcome, deps }) {
  const { downloaded, binaryArtifact } = downloadOutcome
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

export async function hydrateAttachment({ pageId, attachment, generationDir, limits, deps }) {
  const maxBytes = limits?.maxCompressedBytes ?? DEFAULT_XMIND_LIMITS.maxCompressedBytes
  const slug = slugifyAttachmentName(attachment.title)

  const downloadOutcome = await downloadAttachmentBinary({ pageId, attachment, generationDir, slug, maxBytes, deps })
  if (!downloadOutcome.ok) return { artifacts: downloadOutcome.artifacts, failure: downloadOutcome.failure }

  return convertDownloadedAttachment({ pageId, attachment, generationDir, slug, limits, downloadOutcome, deps })
}
