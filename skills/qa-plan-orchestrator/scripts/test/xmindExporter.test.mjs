// Unit tests for scripts/lib/xmindExporter.mjs
import { describe, it, expect } from 'vitest'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { exportXMindFile } from '../lib/xmindExporter.mjs'

const MINIMAL_XMINDMARK = 'Central Topic\n\n- Branch One\n    - Sub One\n- Branch Two\n'

describe('exportXMindFile', () => {
  it('writes a valid .xmind ZIP to the output path and returns true', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'xmind-export-test-'))
    try {
      const outputPath = join(runDir, 'qa_plan_final.xmind')
      const result = await exportXMindFile(MINIMAL_XMINDMARK, outputPath)

      expect(result).toBe(true)
      expect(existsSync(outputPath)).toBe(true)

      // .xmind files are ZIP archives; the magic bytes are PK (0x50 0x4B)
      const buf = await readFile(outputPath)
      expect(buf[0]).toBe(0x50) // 'P'
      expect(buf[1]).toBe(0x4b) // 'K'
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('produces a non-empty file for a single-node mind map', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'xmind-export-single-'))
    try {
      const outputPath = join(runDir, 'single.xmind')
      await exportXMindFile('Root Topic\n', outputPath)

      const buf = await readFile(outputPath)
      expect(buf.length).toBeGreaterThan(100)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })

  it('returns false when the output directory does not exist', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'xmind-export-err-'))
    try {
      const outputPath = join(runDir, 'does-not-exist', 'qa_plan_final.xmind')
      await expect(exportXMindFile(MINIMAL_XMINDMARK, outputPath)).resolves.toBe(false)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})
