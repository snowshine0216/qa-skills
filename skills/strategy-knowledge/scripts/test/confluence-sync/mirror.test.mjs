import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mirrorPage } from '../../lib/confluence-sync/mirror.mjs'

const sha256 = value => createHash('sha256').update(value).digest('hex')

describe('mirrorPage', () => {
  it('writes the first immutable page/attachment versions and skips an unchanged rerun', async () => {
    const root = mkdtempSync(join(tmpdir(), 'sync-mirror-'))
    const input = {
      mirrorRoot: root,
      sourceId: 'fixture',
      page: { page_id: '201', title: 'BCIN-7289', version: 4 },
      body: '# BCIN-7289\n',
      attachments: [{ id: 'a1', version: 2, title: 'plan.xmind', media_type: 'application/octet-stream' }],
      loadAttachment: async () => Buffer.from('xmind-bytes'),
    }
    const first = await mirrorPage(input)
    const second = await mirrorPage(input)

    expect(first).toMatchObject({ writes: 3, downloads: 1 })
    expect(second).toMatchObject({ writes: 0, downloads: 0 })
    expect(first.page_record.body_sha256).toBe(sha256('# BCIN-7289\n'))
    expect(first.page_record.attachments[0].content_sha256).toBe(sha256('xmind-bytes'))
    expect(existsSync(join(root, 'pages/201/versions/4/page.md'))).toBe(true)
    const attachmentSource = JSON.parse(readFileSync(
      join(root, 'pages/201/attachments/a1/versions/2/source.json'),
      'utf8',
    ))
    expect(attachmentSource.blob_path).toMatch(/^\.cache\/blobs\/sha256\//)
    expect(attachmentSource.blob_path).not.toContain(root)
    rmSync(root, { recursive: true, force: true })
  })

  it('adds an attachment version without overwriting its prior bytes', async () => {
    const root = mkdtempSync(join(tmpdir(), 'sync-mirror-'))
    const base = {
      mirrorRoot: root,
      sourceId: 'fixture',
      page: { page_id: '201', title: 'BCIN-7289', version: 4 },
      body: 'body',
      loadAttachment: async attachment => Buffer.from(`bytes-v${attachment.version}`),
    }
    await mirrorPage({ ...base, attachments: [{ id: 'a1', version: 1, title: 'plan.xmind' }] })
    const changed = await mirrorPage({ ...base, attachments: [{ id: 'a1', version: 2, title: 'plan.xmind' }] })

    expect(changed).toMatchObject({ writes: 1, downloads: 1 })
    expect(readFileSync(join(root, 'pages/201/attachments/a1/versions/1/blob.sha256'), 'utf8')).not.toBe(
      readFileSync(join(root, 'pages/201/attachments/a1/versions/2/blob.sha256'), 'utf8'),
    )
    rmSync(root, { recursive: true, force: true })
  })

  it('re-downloads a missing cache blob without rewriting immutable provenance', async () => {
    const root = mkdtempSync(join(tmpdir(), 'sync-mirror-rehydrate-'))
    let loads = 0
    const input = {
      mirrorRoot: root,
      sourceId: 'fixture',
      page: { page_id: '201', title: 'BCIN-7289', version: 4 },
      body: 'body',
      attachments: [{ id: 'a1', version: 1, title: 'plan.xmind' }],
      loadAttachment: async () => { loads += 1; return Buffer.from('stable bytes') },
    }
    const first = await mirrorPage(input)
    const record = first.page_record.attachments[0]
    rmSync(join(root, record.blob_path), { force: true })

    const restored = await mirrorPage(input)

    expect(restored).toMatchObject({ writes: 0, downloads: 1 })
    expect(loads).toBe(2)
    expect(readFileSync(join(root, record.blob_path), 'utf8')).toBe('stable bytes')
    rmSync(root, { recursive: true, force: true })
  })

  it('rejects changed bytes for an existing immutable page identity', async () => {
    const root = mkdtempSync(join(tmpdir(), 'sync-mirror-'))
    const base = {
      mirrorRoot: root,
      sourceId: 'fixture',
      page: { page_id: '201', title: 'BCIN-7289', version: 4 },
      attachments: [],
      loadAttachment: async () => Buffer.alloc(0),
    }
    await mirrorPage({ ...base, body: 'first' })
    await expect(mirrorPage({ ...base, body: 'changed' })).rejects.toThrow('immutable page version conflict')
    expect(readFileSync(join(root, 'pages/201/versions/4/page.md'), 'utf8')).toBe('first')
    rmSync(root, { recursive: true, force: true })
  })

  it('qualifies page and attachment identities by release while preserving legacy callers', async () => {
    const legacyRoot = mkdtempSync(join(tmpdir(), 'sync-mirror-legacy-'))
    const julyRoot = mkdtempSync(join(tmpdir(), 'sync-mirror-july-'))
    const augustRoot = mkdtempSync(join(tmpdir(), 'sync-mirror-august-'))
    const base = {
      sourceId: 'fixture',
      page: { page_id: '201', title: 'BCIN-7289', version: 4 },
      body: 'body',
      attachments: [{ id: 'a1', version: 1, title: 'plan.xmind' }],
      loadAttachment: async () => Buffer.from('bytes'),
    }

    await mirrorPage({ ...base, mirrorRoot: legacyRoot })
    await mirrorPage({ ...base, mirrorRoot: julyRoot, release: '26.07' })
    await mirrorPage({ ...base, mirrorRoot: augustRoot, release: '26.08' })

    expect(JSON.parse(readFileSync(join(legacyRoot, 'pages/201/versions/4/source.json'), 'utf8')).artifact_id)
      .toBe('fixture:page:201@v4')
    expect(JSON.parse(readFileSync(join(julyRoot, 'pages/201/versions/4/source.json'), 'utf8')).artifact_id)
      .toBe('fixture:26.07:page:201@v4')
    expect(JSON.parse(readFileSync(join(augustRoot, 'pages/201/versions/4/source.json'), 'utf8')).artifact_id)
      .toBe('fixture:26.08:page:201@v4')
    const julyAttachment = JSON.parse(readFileSync(
      join(julyRoot, 'pages/201/attachments/a1/versions/1/source.json'), 'utf8',
    ))
    const augustAttachment = JSON.parse(readFileSync(
      join(augustRoot, 'pages/201/attachments/a1/versions/1/source.json'), 'utf8',
    ))
    expect(julyAttachment.artifact_id).toBe('fixture:26.07:attachment:a1@v1')
    expect(augustAttachment.artifact_id).toBe('fixture:26.08:attachment:a1@v1')
    expect(julyAttachment.artifact_id).not.toBe(augustAttachment.artifact_id)
    rmSync(legacyRoot, { recursive: true, force: true })
    rmSync(julyRoot, { recursive: true, force: true })
    rmSync(augustRoot, { recursive: true, force: true })
  })
})
