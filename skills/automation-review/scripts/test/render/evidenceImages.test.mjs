import { describe, it, expect } from 'vitest'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { IMAGE_READ_CAP_BYTES, readEvidenceImages } from '../../lib/render/evidenceImages.mjs'
import { JPEG_THUMB, JPEG_VIEW, PNG_1X1, shotCase } from './fixtures/shots.mjs'

const runDir = () => mkdtempSync(join(tmpdir(), 'ev-images-'))

describe('readEvidenceImages (render I/O edge)', () => {
  it('reads the Spectre image files of the cases from the run folder', async () => {
    const dir = runDir()
    const kase = shotCase()
    mkdirSync(join(dir, 'evidence/TC3001/spectre'), { recursive: true })
    for (const role of ['baseline', 'test']) writeFileSync(join(dir, `evidence/TC3001/spectre/${role}.png`), PNG_1X1)
    const images = await readEvidenceImages(dir, [kase])
    expect(Object.keys(images).toSorted()).toEqual(['evidence/TC3001/spectre/baseline.png', 'evidence/TC3001/spectre/test.png'])
    expect(images['evidence/TC3001/spectre/baseline.png']).toEqual(PNG_1X1)
  })

  it('also reads the <name>.thumb.jpg / <name>.view.jpg copies next to each image, when present', async () => {
    const dir = runDir()
    const kase = shotCase()
    mkdirSync(join(dir, 'evidence/TC3001/spectre'), { recursive: true })
    writeFileSync(join(dir, 'evidence/TC3001/spectre/baseline.png'), PNG_1X1)
    writeFileSync(join(dir, 'evidence/TC3001/spectre/baseline.thumb.jpg'), JPEG_THUMB)
    writeFileSync(join(dir, 'evidence/TC3001/spectre/baseline.view.jpg'), JPEG_VIEW)
    writeFileSync(join(dir, 'evidence/TC3001/spectre/test.thumb.jpg'), JPEG_THUMB)
    const images = await readEvidenceImages(dir, [kase])
    expect(Object.keys(images).toSorted()).toEqual([
      'evidence/TC3001/spectre/baseline.png', 'evidence/TC3001/spectre/baseline.thumb.jpg', 'evidence/TC3001/spectre/baseline.view.jpg',
      'evidence/TC3001/spectre/test.thumb.jpg',
    ])
    expect(images['evidence/TC3001/spectre/baseline.view.jpg']).toEqual(JPEG_VIEW)
  })

  it('skips unsafe paths, non-image kinds and files over the cap', async () => {
    const dir = runDir()
    writeFileSync(join(dir, 'big.png'), Buffer.alloc(16))
    const kase = shotCase({ over: { evidence: [
      { kind: 'spectre-baseline', path: '../outside.png', url: null, sha256: 'a'.repeat(64) },
      { kind: 'spectre-test', path: '/etc/passwd', url: null, sha256: 'a'.repeat(64) },
      { kind: 'console-excerpt', path: 'big.png', url: null, sha256: 'a'.repeat(64) },
      { kind: 'spectre-diff', path: 'big.png', url: null, sha256: 'a'.repeat(64) },
    ] } })
    expect(IMAGE_READ_CAP_BYTES).toBe(15 * 1024 * 1024)
    expect(await readEvidenceImages(dir, [kase], { cap: 8 })).toEqual({})
    expect(Object.keys(await readEvidenceImages(dir, [kase]))).toEqual(['big.png'])
  })
})
