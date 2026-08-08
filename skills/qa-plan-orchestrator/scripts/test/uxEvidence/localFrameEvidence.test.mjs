import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ingestLocalFrameEvidence, validateLocalFrameEvidence } from '../../lib/uxEvidence/localFrameEvidence.mjs'

let root
let sourceDir
let runDir

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'local-figma-'))
  sourceDir = join(root, 'source')
  runDir = join(root, 'run')
  mkdirSync(sourceDir)
  mkdirSync(join(runDir, 'context'), { recursive: true })
})

afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('ingestLocalFrameEvidence', () => {
  it('copies PNGs in stable order and records their literal bytes and hashes', async () => {
    writeFileSync(join(sourceDir, 'B.png'), Buffer.from([2, 3, 4]))
    writeFileSync(join(sourceDir, 'a.PNG'), Buffer.from([1]))
    writeFileSync(join(sourceDir, 'notes.txt'), 'not UX evidence')

    const result = await ingestLocalFrameEvidence({
      featureId: 'BCIN-8194', sourceDir, runDir, declaredBy: 'cli',
    })

    expect(result.manifest.source).toMatchObject({ kind: 'provided_local', declared_by: 'cli' })
    expect(result.manifest.frames.map((row) => row.filename)).toEqual(['a.PNG', 'B.png'])
    expect(result.manifest.frames.map((row) => row.bytes)).toEqual([1, 3])
    expect(result.manifest.frames.every((row) => /^[a-f0-9]{64}$/.test(row.sha256))).toBe(true)
    expect(readFileSync(join(runDir, 'context', 'figma_frames', 'B.png'))).toEqual(Buffer.from([2, 3, 4]))
    expect(JSON.parse(readFileSync(result.manifestPath, 'utf8'))).toEqual(result.manifest)
  })

  it('binds the source run and first capture timestamp without backdating on resume', async () => {
    writeFileSync(join(sourceDir, 'frame.png'), 'frame')
    const first = await ingestLocalFrameEvidence({
      featureId: 'BCIN-8194', sourceDir, runDir, declaredBy: 'cli',
      capturedAt: '2026-08-07T09:00:00.000Z',
    })
    const resumed = await ingestLocalFrameEvidence({
      featureId: 'BCIN-8194', sourceDir, runDir, declaredBy: 'cli',
      capturedAt: '2026-08-08T09:00:00.000Z',
    })

    expect(first.manifest).toMatchObject({
      schema_version: 2,
      source: {
        kind: 'provided_local', run_id: 'run', captured_at: '2026-08-07T09:00:00.000Z',
      },
    })
    expect(resumed.manifest).toEqual(first.manifest)
  })

  it('rejects an empty directory instead of falling back to a live capture', async () => {
    await expect(ingestLocalFrameEvidence({ featureId: 'BCIN-8194', sourceDir, runDir }))
      .rejects.toThrow(/no PNG frames/i)
  })

  it('rejects symlinked frame entries so evidence cannot escape the declared directory', async () => {
    const outside = join(root, 'outside.png')
    writeFileSync(outside, 'outside')
    symlinkSync(outside, join(sourceDir, 'escape.png'))

    await expect(ingestLocalFrameEvidence({ featureId: 'BCIN-8194', sourceDir, runDir }))
      .rejects.toThrow(/symbolic link/i)
  })

  it('is idempotent for identical bytes and refuses evidence drift on resume', async () => {
    const frame = join(sourceDir, 'frame.png')
    writeFileSync(frame, 'v1')
    const first = await ingestLocalFrameEvidence({ featureId: 'BCIN-8194', sourceDir, runDir })
    const second = await ingestLocalFrameEvidence({ featureId: 'BCIN-8194', sourceDir, runDir })
    expect(second.manifest).toEqual(first.manifest)

    writeFileSync(frame, 'v2')
    await expect(ingestLocalFrameEvidence({ featureId: 'BCIN-8194', sourceDir, runDir }))
      .rejects.toThrow(/changed since this run captured/i)
  })

  it('rejects extra unmanifested PNGs and a manifest copied from another run', async () => {
    writeFileSync(join(sourceDir, 'frame.png'), 'v1')
    const first = await ingestLocalFrameEvidence({ featureId: 'BCIN-8194', sourceDir, runDir })
    writeFileSync(join(runDir, 'context', 'figma_frames', 'extra.png'), 'foreign')
    await expect(ingestLocalFrameEvidence({ featureId: 'BCIN-8194', sourceDir, runDir }))
      .rejects.toThrow(/changed since this run captured/i)
    expect((await validateLocalFrameEvidence({ featureId: 'BCIN-8194', runDir })).valid).toBe(false)

    rmSync(join(runDir, 'context', 'figma_frames', 'extra.png'))
    const copied = { ...first.manifest, source: { ...first.manifest.source, run_id: 'another-run' } }
    writeFileSync(first.manifestPath, JSON.stringify(copied))
    expect((await validateLocalFrameEvidence({ featureId: 'BCIN-8194', runDir })).valid).toBe(false)
  })
})
