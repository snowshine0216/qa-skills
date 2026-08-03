import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseXMindMarkToXMindFile } from '@markxmind/markxmind-core'
import { classifyAttachment, sanitizeAttachmentTitle } from '../../lib/confluence-sync/attachmentClassifier.mjs'
import { ingestReleaseAttachments } from '../../lib/confluence-sync/attachmentIngest.mjs'
import { sanitizeMirrorMetadata } from '../../lib/confluence-sync/sanitizeMirrorMetadata.mjs'

const dirs = []
const tempDir = () => { const value = mkdtempSync(join(tmpdir(), 'attachment-ingest-')); dirs.push(value); return value }
afterEach(() => dirs.splice(0).forEach(dir => rmSync(dir, { recursive: true, force: true })))

describe('attachment classification and ingestion', () => {
  it('recognizes both XMind MIME variants and extension fallback', () => {
    expect(classifyAttachment({ title: 'a.bin', media_type: 'application/x-xmind' }).kind).toBe('xmind')
    expect(classifyAttachment({ title: 'a.bin', media_type: 'application/vnd.xmind.workbook' }).kind).toBe('xmind')
    expect(classifyAttachment({ title: 'a.xmind', media_type: 'application/octet-stream' }).kind).toBe('xmind')
    expect(classifyAttachment({ title: 'a.png', media_type: 'image/png' }).kind).toBe('image')
    expect(classifyAttachment({ title: 'a.pdf', media_type: 'application/pdf' }).kind).toBe('document-file')
  })

  it('redacts signed-token filenames while retaining a stable extension and attachment identity', () => {
    const title = 'binary?token=eyJhbGciOiJIUzI1NiJ9.payload.signature'
    expect(sanitizeAttachmentTitle(title, { attachmentId: 'att-1', mediaType: 'image/png' })).toBe('attachment-att-1.png')
  })

  it('converts XMind, classifies other files, and represents a page with no attachments as absent', async () => {
    const root = tempDir()
    const bytes = Buffer.from(await parseXMindMarkToXMindFile('Root\n- Test\n'))
    const blobPath = '.cache/blobs/sha256/source'
    await mkdir(join(root, '.cache/blobs/sha256'), { recursive: true })
    await writeFile(join(root, blobPath), bytes)
    const manifest = {
      source_id: 'fixture',
      pages: [
        { page_id: '1', attachments: [{ artifact_id: 'fixture:attachment:a@v1', attachment_id: 'a', attachment_version: 1, title: 'plan.xmind', media_type: 'application/x-xmind', content_sha256: 'source', blob_path: blobPath }] },
        { page_id: '2', attachments: [{ artifact_id: 'fixture:attachment:i@v1', attachment_id: 'i', attachment_version: 1, title: 'image.png', media_type: 'image/png', content_sha256: 'image', blob_path: '.cache/missing' }] },
        { page_id: '3', attachments: [] },
      ],
    }

    const result = await ingestReleaseAttachments({ mirrorRoot: root, manifest, workerLimit: 2 })

    expect(result.counts).toMatchObject({ total: 2, eligible_xmind: 1, converted: 1, unsupported: 1, absent_pages: 1, unresolved_xmind: 0 })
    expect(result.records.map(record => record.status)).toEqual(['converted', 'unsupported', 'absent'])
    const derivedPath = join(root, 'pages/1/attachments/a/versions/1/derived/xmindmark.md')
    expect(readFileSync(derivedPath, 'utf8')).toContain('Root')
    rmSync(derivedPath)

    const recovered = await ingestReleaseAttachments({ mirrorRoot: root, manifest, workerLimit: 2 })

    expect(recovered.counts.converted).toBe(1)
    expect(existsSync(derivedPath)).toBe(true)
  })

  it('redacts credential-bearing source titles and replaces the deterministic snapshot', async () => {
    const root = tempDir()
    const sourcePath = join(root, 'pages/1/attachments/a/versions/1/source.json')
    const tokenTitle = 'binary?token=eyJhbGciOiJIUzI1NiJ9.payload.signature'
    const attachment = {
      artifact_id: 'fixture:attachment:a@v1', attachment_id: 'a', attachment_version: 1,
      title: tokenTitle, media_type: 'image/png', content_sha256: 'a'.repeat(64), blob_path: '.cache/a',
    }
    const manifest = {
      schema_version: 1, source_id: 'fixture', release: '26.08', snapshot_id: `sha256:${'b'.repeat(64)}`,
      pages: [{ page_id: '1', title: 'Page', version: 1, status: 'mirrored', body_sha256: 'c', body_path: 'page.md', attachments: [attachment] }],
      tombstones: [], counts: {},
    }
    await mkdir(join(root, 'snapshots'), { recursive: true })
    await mkdir(join(root, 'pages/1/attachments/a/versions/1'), { recursive: true })
    await writeFile(sourcePath, JSON.stringify(attachment))
    await writeFile(join(root, 'manifest.json'), JSON.stringify(manifest))
    await writeFile(join(root, 'snapshots', `${'b'.repeat(64)}.json`), JSON.stringify(manifest))

    const result = await sanitizeMirrorMetadata(root)

    expect(result.changed_attachments).toBe(1)
    expect(readFileSync(sourcePath, 'utf8')).not.toContain('token=')
    const current = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'))
    expect(current.pages[0].attachments[0].title).toBe('attachment-a.png')
    expect(current.snapshot_id).not.toBe(manifest.snapshot_id)
  })
})
