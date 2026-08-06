import { createHash } from 'node:crypto'
import { access, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import { sanitizeAttachmentTitle } from './attachmentClassifier.mjs'

const sha256 = value => createHash('sha256').update(value).digest('hex')
const exists = path => access(path).then(() => true).catch(() => false)
const json = value => `${JSON.stringify(value, null, 2)}\n`
const artifactId = (sourceId, release, kind, id, version) => (
  `${sourceId}:${release ? `${release}:` : ''}${kind}:${id}@v${version}`
)

const pageVersionPath = (root, page) => join(root, 'pages', page.page_id, 'versions', String(page.version))
const attachmentVersionPath = (root, page, attachment) => (
  join(root, 'pages', page.page_id, 'attachments', String(attachment.id), 'versions', String(attachment.version))
)
const blobPath = (root, digest) => join(root, '.cache', 'blobs', 'sha256', digest.slice(0, 2), digest)

async function writeImmutableDirectory(target, writeContents) {
  if (await exists(target)) return false
  const temp = `${target}.${process.pid}.tmp`
  await rm(temp, { recursive: true, force: true })
  await mkdir(temp, { recursive: true })
  try {
    await writeContents(temp)
    await mkdir(dirname(target), { recursive: true })
    await rename(temp, target)
    return true
  } catch (error) {
    await rm(temp, { recursive: true, force: true })
    throw error
  }
}

export async function mirrorPageVersion(root, sourceId, page, body, release) {
  const target = pageVersionPath(root, page)
  const bodySha256 = sha256(body)
  if (await exists(target)) {
    const existing = JSON.parse(await readFile(join(target, 'source.json'), 'utf8'))
    if (existing.content_sha256 !== bodySha256) {
      throw new Error(`immutable page version conflict for ${page.page_id}@v${page.version}`)
    }
    return { writes: 0, body_sha256: bodySha256, body_path: join(target, 'page.md') }
  }
  const source = {
    artifact_id: artifactId(sourceId, release, 'page', page.page_id, page.version),
    source_id: sourceId,
    page_id: page.page_id,
    page_version: page.version,
    title: page.title,
    content_sha256: bodySha256,
  }
  await writeImmutableDirectory(target, async temp => {
    await writeFile(join(temp, 'page.md'), body, 'utf8')
    await writeFile(join(temp, 'source.json'), json(source), 'utf8')
  })
  return { writes: 2, body_sha256: bodySha256, body_path: join(target, 'page.md') }
}

async function storeBlob(root, bytes, digest) {
  const target = blobPath(root, digest)
  if (await exists(target)) return target
  await mkdir(dirname(target), { recursive: true })
  const temp = `${target}.${process.pid}.tmp`
  await writeFile(temp, bytes)
  try {
    await rename(temp, target)
  } catch (error) {
    if (!await exists(target)) throw error
    await rm(temp, { force: true })
  }
  return target
}

export async function mirrorAttachmentVersion(root, sourceId, page, attachment, loadAttachment, release) {
  const target = attachmentVersionPath(root, page, attachment)
  if (await exists(target)) {
    const record = JSON.parse(await readFile(join(target, 'source.json'), 'utf8'))
    if (await exists(join(root, record.blob_path))) return { record, writes: 0, downloads: 0 }
    const bytes = await loadAttachment(attachment)
    const digest = sha256(bytes)
    if (digest !== record.content_sha256) {
      throw new Error(`immutable attachment version conflict for ${attachment.id}@v${attachment.version}`)
    }
    await storeBlob(root, bytes, digest)
    return { record, writes: 0, downloads: 1 }
  }
  const bytes = await loadAttachment(attachment)
  const contentSha256 = sha256(bytes)
  const storedBlob = await storeBlob(root, bytes, contentSha256)
  const record = {
    artifact_id: artifactId(sourceId, release, 'attachment', attachment.id, attachment.version),
    attachment_id: String(attachment.id),
    attachment_version: attachment.version,
    title: sanitizeAttachmentTitle(attachment.title, {
      attachmentId: attachment.id,
      mediaType: attachment.media_type ?? attachment.mediaType,
    }),
    media_type: attachment.media_type ?? attachment.mediaType ?? null,
    file_size: bytes.length,
    content_sha256: contentSha256,
    blob_path: relative(root, storedBlob),
  }
  await writeImmutableDirectory(target, async temp => {
    await writeFile(join(temp, 'source.json'), json(record), 'utf8')
    await writeFile(join(temp, 'blob.sha256'), `${contentSha256}\n`, 'utf8')
  })
  return { record, writes: 1, downloads: 1 }
}

export async function mirrorPage({ mirrorRoot, sourceId, release, page, body, attachments, loadAttachment }) {
  const pageResult = await mirrorPageVersion(mirrorRoot, sourceId, page, body, release)
  const attachmentResults = []
  for (const attachment of attachments) {
    attachmentResults.push(await mirrorAttachmentVersion(
      mirrorRoot, sourceId, page, attachment, loadAttachment, release,
    ))
  }
  return {
    writes: pageResult.writes + attachmentResults.reduce((sum, result) => sum + result.writes, 0),
    downloads: attachmentResults.reduce((sum, result) => sum + result.downloads, 0),
    page_record: {
      page_id: page.page_id,
      title: page.title,
      version: page.version,
      status: 'mirrored',
      body_path: pageResult.body_path,
      body_sha256: pageResult.body_sha256,
      attachments: attachmentResults.map(result => result.record)
        .sort((left, right) => left.artifact_id.localeCompare(right.artifact_id)),
    },
  }
}
