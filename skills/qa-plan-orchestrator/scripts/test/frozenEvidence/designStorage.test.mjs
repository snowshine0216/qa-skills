import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { bindConfluenceExport, bindFigmaFrames, projectDesignManifestFiles, validateStorageNoReplaceTarget } from '../../lib/frozenEvidence/capture/designStorage.mjs'
import { renderFamily } from '../../lib/frozenEvidence/capture/familyContracts.mjs'

const roots = []
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const artifact = async ({ root, name, bytes }) => {
  const path = join(root, 'provider-artifacts', name)
  await mkdir(join(root, 'provider-artifacts'), { recursive: true })
  await writeFile(path, bytes)
  return { path, sha256: digest(bytes), byte_size: bytes.length }
}

afterEach(async () => Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true }))))

describe('design provider byte binding', () => {
  it('binds a complete Confluence export to the exact authorized URL and actual bytes', async () => {
    const root = await mkdtemp(join(tmpdir(), 'qpo-design-storage-')); roots.push(root)
    const exported = await artifact({ root, name: 'design.md', bytes: Buffer.from('# Complete design\n') })
    await expect(bindConfluenceExport({ outputRoot: root, sourceUrl: 'https://confluence.test/page/1', expectedSourceUrl: 'https://confluence.test/page/1', exportedBody: { ...exported, complete: true } })).resolves.toMatchObject({ source_url: 'https://confluence.test/page/1', exported_body: { path: await realpath(exported.path), sha256: exported.sha256, byte_size: exported.byte_size, complete: true } })
  })

  it('rejects a Confluence export that is outside, linked, incomplete, or has a stale digest', async () => {
    const root = await mkdtemp(join(tmpdir(), 'qpo-design-storage-')); roots.push(root)
    const exported = await artifact({ root, name: 'design.md', bytes: Buffer.from('body') })
    await expect(bindConfluenceExport({ outputRoot: root, sourceUrl: 'https://confluence.test/page/1', expectedSourceUrl: 'https://confluence.test/page/1', exportedBody: { ...exported, complete: false } })).rejects.toThrow(/complete/i)
    await expect(bindConfluenceExport({ outputRoot: root, sourceUrl: 'https://confluence.test/page/1', expectedSourceUrl: 'https://confluence.test/page/1', exportedBody: { ...exported, sha256: 'a'.repeat(64), complete: true } })).rejects.toThrow(/digest/i)
    const outside = join(root, '..', 'outside-design.md'); await writeFile(outside, 'body')
    await expect(bindConfluenceExport({ outputRoot: root, sourceUrl: 'https://confluence.test/page/1', expectedSourceUrl: 'https://confluence.test/page/1', exportedBody: { ...exported, path: outside, complete: true } })).rejects.toThrow(/contained|outside/i)
    const linked = join(root, 'provider-artifacts', 'linked.md'); await symlink(exported.path, linked)
    await expect(bindConfluenceExport({ outputRoot: root, sourceUrl: 'https://confluence.test/page/1', expectedSourceUrl: 'https://confluence.test/page/1', exportedBody: { ...exported, path: linked, complete: true } })).rejects.toThrow(/symbolic|regular/i)
  })

  it('binds each and only each authorized Figma view to actual PNG bytes', async () => {
    const root = await mkdtemp(join(tmpdir(), 'qpo-design-storage-')); roots.push(root)
    const overview = await artifact({ root, name: 'overview.png', bytes: Buffer.from('png-overview') })
    const design = await artifact({ root, name: 'design.png', bytes: Buffer.from('png-design') })
    const bound = await bindFigmaFrames({ outputRoot: root, sourceUrl: 'https://figma.test/file/1', expectedSourceUrl: 'https://figma.test/file/1', requestedViewIds: ['overview', 'design'], views: [{ requested_view: 'overview', captured_view: 'overview', ...overview }, { requested_view: 'design', captured_view: 'design', ...design }] })
    expect(bound.views.map(view => view.requested_view)).toEqual(['design', 'overview'])
    expect(bound.views.map(view => view.bytes_sha256)).toEqual([design.sha256, overview.sha256])
  })

  it('rejects missing, duplicate, linked, outside, tampered, and substituted Figma frames', async () => {
    const root = await mkdtemp(join(tmpdir(), 'qpo-design-storage-')); roots.push(root)
    const frame = await artifact({ root, name: 'overview.png', bytes: Buffer.from('png') })
    const args = { outputRoot: root, sourceUrl: 'https://figma.test/file/1', expectedSourceUrl: 'https://figma.test/file/1', requestedViewIds: ['overview'], views: [{ requested_view: 'overview', captured_view: 'overview', ...frame }] }
    await expect(bindFigmaFrames({ ...args, sourceUrl: 'https://figma.test/file/foreign' })).rejects.toThrow(/source URL/i)
    await expect(bindFigmaFrames({ ...args, views: [] })).rejects.toThrow(/requested/i)
    await expect(bindFigmaFrames({ ...args, views: [...args.views, args.views[0]] })).rejects.toThrow(/duplicate/i)
    await writeFile(frame.path, 'changed')
    await expect(bindFigmaFrames(args)).rejects.toThrow(/digest|size/i)
  })

  it('provides no-follow/no-replace validation for response and final-output targets', async () => {
    const root = await mkdtemp(join(tmpdir(), 'qpo-design-storage-')); roots.push(root)
    const parent = join(root, 'frozen-inputs', 'BCVE-6124', 'unified'); await mkdir(parent, { recursive: true })
    const target = join(parent, 'figma.json')
    await expect(validateStorageNoReplaceTarget({ outputRoot: root, path: target })).resolves.toMatchObject({ path: target })
    await writeFile(target, 'published')
    await expect(validateStorageNoReplaceTarget({ outputRoot: root, path: target })).rejects.toThrow(/already exists/i)
    const linked = join(root, 'linked'); await symlink(parent, linked)
    await expect(validateStorageNoReplaceTarget({ outputRoot: root, path: join(linked, 'other.json') })).rejects.toThrow(/regular directories/i)
  })

  it('makes unified family rendering retain only byte-verified design evidence', async () => {
    const root = await mkdtemp(join(tmpdir(), 'qpo-design-storage-')); roots.push(root)
    const exported = await artifact({ root, name: 'export.md', bytes: Buffer.from('complete page') })
    const request = { outputRoot: root, lane: 'unified', caseId: 'BCVE-6124', source_contract: { lane_contract: { design_evidence: 'retrospective' }, confluence: { source_url: 'https://confluence.test/page/1' } } }
    const rendered = await renderFamily({ family: 'confluence_se', request, envelope: { payload: { source_url: 'https://confluence.test/page/1', exported_body: { ...exported, complete: true } } } })
    expect(rendered.provider.exported_body).toMatchObject({ path: await realpath(exported.path), sha256: exported.sha256, byte_size: exported.byte_size, complete: true })
  })

  it('makes unified Figma family rendering retain byte-verified frames', async () => {
    const root = await mkdtemp(join(tmpdir(), 'qpo-design-storage-')); roots.push(root)
    const frame = await artifact({ root, name: 'overview.png', bytes: Buffer.from('image') })
    const request = { outputRoot: root, lane: 'unified', caseId: 'BCVE-6124', source_contract: { lane_contract: { design_evidence: 'retrospective' }, figma: { source_url: 'https://figma.test/file/1', requested_view_ids: ['overview'] } } }
    const rendered = await renderFamily({ family: 'figma', request, envelope: { payload: { source_url: 'https://figma.test/file/1', requested_view_ids: ['overview'], views: [{ requested_view: 'overview', captured_view: 'overview', ...frame }] } } })
    expect(rendered.provider.views[0]).toMatchObject({ path: await realpath(frame.path), bytes_sha256: frame.sha256, byte_size: frame.byte_size })
  })

  it('requires worker-published design bytes to be stored in that lane', async () => {
    const root = await mkdtemp(join(tmpdir(), 'qpo-design-storage-')); roots.push(root)
    const laneRoot = join(root, 'frozen-inputs', 'BCVE-6124', 'unified'); await mkdir(laneRoot, { recursive: true })
    const frame = await artifact({ root, name: 'outside-lane.png', bytes: Buffer.from('image') })
    const request = { outputRoot: root, outputPath: join(laneRoot, 'figma.json'), lane: 'unified', caseId: 'BCVE-6124', source_contract: { lane_contract: { design_evidence: 'retrospective' }, figma: { source_url: 'https://figma.test/file/1', requested_view_ids: ['overview'] } } }
    await expect(renderFamily({ family: 'figma', request, envelope: { payload: { source_url: 'https://figma.test/file/1', requested_view_ids: ['overview'], views: [{ requested_view: 'overview', captured_view: 'overview', ...frame }] } } })).rejects.toThrow(/contained|outputRoot/i)
  })

  it('projects Confluence and Figma raw bytes as safe, unique manifest rows rooted at the lane', async () => {
    const root = await mkdtemp(join(tmpdir(), 'qpo-design-storage-')); roots.push(root)
    const laneRoot = join(root, 'frozen-inputs', 'BCVE-6124', 'unified')
    const exported = await artifact({ root: laneRoot, name: 'design.md', bytes: Buffer.from('body') })
    const overview = await artifact({ root: laneRoot, name: 'overview.png', bytes: Buffer.from('overview') })
    const popover = await artifact({ root: laneRoot, name: 'popover.png', bytes: Buffer.from('popover') })
    const confluence = await projectDesignManifestFiles({ family: 'confluence_se', laneRoot, provider: { exported_body: { ...exported, complete: true } } })
    const figma = await projectDesignManifestFiles({ family: 'figma', laneRoot, provider: { views: [{ requested_view: 'overview', ...overview, bytes_sha256: overview.sha256 }, { requested_view: 'popover', ...popover, bytes_sha256: popover.sha256 }] } })
    expect(confluence).toEqual([{ source_path: 'provider-artifacts/design.md', target_path: 'context/confluence_se/exported-body.md', byte_size: exported.byte_size, sha256: exported.sha256 }])
    expect(figma.map(row => row.target_path)).toEqual(['context/figma/frames/overview.png', 'context/figma/frames/popover.png'])
    expect(new Set([...confluence, ...figma].map(row => row.target_path)).size).toBe(3)
  })

  it('rejects raw design artifacts outside the lane or duplicate projected frame targets', async () => {
    const root = await mkdtemp(join(tmpdir(), 'qpo-design-storage-')); roots.push(root)
    const laneRoot = join(root, 'frozen-inputs', 'BCVE-6124', 'unified'); await mkdir(laneRoot, { recursive: true })
    const outside = await artifact({ root, name: 'outside.png', bytes: Buffer.from('outside') })
    await expect(projectDesignManifestFiles({ family: 'figma', laneRoot, provider: { views: [{ requested_view: 'overview', ...outside, bytes_sha256: outside.sha256 }] } })).rejects.toThrow(/contained|outputRoot/i)
    const first = await artifact({ root: laneRoot, name: 'first.png', bytes: Buffer.from('first') })
    const second = await artifact({ root: laneRoot, name: 'second.png', bytes: Buffer.from('second') })
    await expect(projectDesignManifestFiles({ family: 'figma', laneRoot, provider: { views: [{ requested_view: 'same', ...first, bytes_sha256: first.sha256 }, { requested_view: 'same', ...second, bytes_sha256: second.sha256 }] } })).rejects.toThrow(/duplicate/i)
  })
})
