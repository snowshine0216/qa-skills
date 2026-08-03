import { existsSync } from 'node:fs'
import { readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { buildSourceManifest } from './manifest.mjs'
import { sanitizeAttachmentRecord } from './attachmentClassifier.mjs'
import { atomicWriteJson } from './writeCoordinator.mjs'

const sourcePathFor = (root, page, attachment) => join(
  root, 'pages', String(page.page_id), 'attachments', String(attachment.attachment_id),
  'versions', String(attachment.attachment_version), 'source.json',
)

const sanitizedPage = page => ({
  ...page,
  attachments: page.attachments.map(sanitizeAttachmentRecord),
})

export async function sanitizeMirrorMetadata(root) {
  const manifestPath = join(root, 'manifest.json')
  const previous = JSON.parse(await readFile(manifestPath, 'utf8'))
  const pages = previous.pages.map(sanitizedPage)
  let changedAttachments = 0
  for (let index = 0; index < previous.pages.length; index += 1) {
    const beforePage = previous.pages[index]
    const afterPage = pages[index]
    for (let attachmentIndex = 0; attachmentIndex < beforePage.attachments.length; attachmentIndex += 1) {
      const before = beforePage.attachments[attachmentIndex]
      const after = afterPage.attachments[attachmentIndex]
      if (before.title === after.title) continue
      changedAttachments += 1
      const sourcePath = sourcePathFor(root, beforePage, before)
      const source = JSON.parse(await readFile(sourcePath, 'utf8'))
      await atomicWriteJson(sourcePath, { ...source, title: after.title })
    }
  }
  if (changedAttachments === 0) {
    return { changed_attachments: 0, previous_snapshot_id: previous.snapshot_id, snapshot_id: previous.snapshot_id }
  }
  const next = buildSourceManifest({
    sourceId: previous.source_id,
    release: previous.release,
    pages,
    tombstones: previous.tombstones,
  })
  await atomicWriteJson(manifestPath, next)
  await atomicWriteJson(join(root, 'snapshots', `${next.snapshot_id.slice(7)}.json`), next)
  const oldSnapshot = join(root, 'snapshots', `${previous.snapshot_id.slice(7)}.json`)
  if (oldSnapshot !== join(root, 'snapshots', `${next.snapshot_id.slice(7)}.json`) && existsSync(oldSnapshot)) {
    await rm(oldSnapshot)
  }
  return {
    changed_attachments: changedAttachments,
    previous_snapshot_id: previous.snapshot_id,
    snapshot_id: next.snapshot_id,
  }
}
