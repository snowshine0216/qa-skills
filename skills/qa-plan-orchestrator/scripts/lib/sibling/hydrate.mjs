// Per-candidate hydration: page body + XMind attachment download/convert
// (spec §6, plan Task 11b). I/O edge — every remote call goes through
// injected `deps` (read-client fns + convertXMindToMarkdown); this module
// re-hashes every written file from disk so artifact rows always reflect
// what actually landed in `generationDir`, regardless of what a given
// `deps` implementation happens to report.
//
// Attachment-specific mechanics (size-limit enforcement, binary download,
// markdown conversion) live in attachmentHydration.mjs — this module is the
// page-body leg plus the composition root that ties both legs together.
import { join } from 'node:path'
import { toArtifactRow, hydrationFailure, hydrateAttachment } from './attachmentHydration.mjs'

const ATTACHMENT_PAGE_LIMIT = 50

function pageMdPath(generationDir, pageId) {
  return join(generationDir, `${pageId}.page.md`)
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
