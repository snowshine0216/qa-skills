import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { readdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  createDiskProjectionReader,
  resolveServeProjectionPath,
} from '../../lib/http/diskProjection.mjs'

const tempDir = () => mkdtempSync(join(tmpdir(), 'cdt-disk-proj-'))
const readText = (path) => readFile(path, 'utf8')

const resolvePath = (input) => resolveServeProjectionPath({
  readdir,
  readText,
  ...input,
})

const writeJson = (file, value) => {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, `${JSON.stringify(value)}\n`)
}

const hourProjection = (outputDir, hourId, value = { revision: hourId }) => {
  const path = join(outputDir, 'runtime', 'hours', hourId, 'projection.json')
  writeJson(path, value)
  return path
}

describe('resolveServeProjectionPath', () => {
  it('prefers --projection over manifest and hours', async () => {
    const outputDir = tempDir()
    writeJson(join(outputDir, 'manifest.json'), { generationId: 'gen-1' })
    writeJson(join(outputDir, 'generations', 'gen-1', 'projection.json'), { revision: 'gen' })
    hourProjection(outputDir, 'run-2026-08-15T15')
    const projectionPath = join(outputDir, 'override.json')
    expect(await resolvePath({ outputDir, projectionPath })).toBe(projectionPath)
  })

  it('uses manifest generationId when no --projection', async () => {
    const outputDir = tempDir()
    const generation = join(outputDir, 'generations', 'gen-42', 'projection.json')
    writeJson(join(outputDir, 'manifest.json'), { generationId: 'gen-42' })
    writeJson(generation, { revision: 'gen-42' })
    hourProjection(outputDir, 'run-2026-08-15T15')
    expect(await resolvePath({ outputDir })).toBe(generation)
  })

  it('accepts generation: "generations/<id>"', async () => {
    const outputDir = tempDir()
    const generation = join(outputDir, 'generations', 'gen-7', 'projection.json')
    writeJson(join(outputDir, 'manifest.json'), { generation: 'generations/gen-7' })
    writeJson(generation, { revision: 'gen-7' })
    expect(await resolvePath({ outputDir })).toBe(generation)
  })

  it('falls back to the latest hour when there is no manifest', async () => {
    const outputDir = tempDir()
    hourProjection(outputDir, 'run-2026-08-15T14')
    const latest = hourProjection(outputDir, 'run-2026-08-15T15')
    expect(await resolvePath({ outputDir })).toBe(latest)
  })

  it('ignores hour dirs without projection.json', async () => {
    const outputDir = tempDir()
    const ready = hourProjection(outputDir, 'run-2026-08-15T14')
    mkdirSync(join(outputDir, 'runtime', 'hours', 'run-2026-08-15T15'), { recursive: true })
    expect(await resolvePath({ outputDir })).toBe(ready)
  })

  it('returns null when outputDir is empty / missing', async () => {
    const empty = tempDir()
    expect(await resolvePath({ outputDir: empty })).toBeNull()
    expect(await resolvePath({ outputDir: join(empty, 'missing') })).toBeNull()
  })

  it('falls back to the latest hour when the generation file is missing', async () => {
    const outputDir = tempDir()
    writeJson(join(outputDir, 'manifest.json'), { generationId: 'dead' })
    const latest = hourProjection(outputDir, 'run-2026-08-15T15')
    expect(await resolvePath({ outputDir })).toBe(latest)
  })

  it('ignores a generationId that escapes the output dir', async () => {
    const outputDir = tempDir()
    writeJson(join(outputDir, 'manifest.json'), { generationId: '../../secrets' })
    const latest = hourProjection(outputDir, 'run-2026-08-15T15')
    expect(await resolvePath({ outputDir })).toBe(latest)
  })
})

describe('createDiskProjectionReader', () => {
  it('returns null when path is null', () => {
    expect(createDiskProjectionReader({ path: null, readFile })).toBeNull()
  })

  it('returns parsed JSON for a written file', async () => {
    const file = join(tempDir(), 'projection.json')
    const payload = { revision: 'run-2026-08-15T15', rows: [{ issueKey: 'BCDA-1' }] }
    writeJson(file, payload)
    const readProjection = createDiskProjectionReader({ path: file, readFile })
    expect(await readProjection()).toEqual(payload)
  })
})
