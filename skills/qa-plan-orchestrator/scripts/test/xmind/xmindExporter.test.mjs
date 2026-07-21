// Unit tests for scripts/lib/xmindExporter.mjs
import { describe, it, expect } from 'vitest'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import JSZip from 'jszip'
import { exportXMindFile, stripTitleUnedited } from '../../lib/xmind/xmindExporter.mjs'

const MINIMAL_XMINDMARK = 'Central Topic\n\n- Branch One\n    - Sub One\n- Branch Two\n'

// Recursively assert no `titleUnedited` key survives anywhere in the structure.
const hasTitleUnedited = (node) => {
  if (Array.isArray(node)) return node.some(hasTitleUnedited)
  if (node !== null && typeof node === 'object') {
    return Object.entries(node).some(
      ([key, value]) => key === 'titleUnedited' || hasTitleUnedited(value),
    )
  }
  return false
}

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

  it('strips the titleUnedited placeholder flag so XMind keeps text on double-click', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'xmind-export-flag-'))
    try {
      const outputPath = join(runDir, 'qa_plan_final.xmind')
      await exportXMindFile(MINIMAL_XMINDMARK, outputPath)

      const zip = await JSZip.loadAsync(await readFile(outputPath))
      const content = JSON.parse(await zip.file('content.json').async('string'))

      // Every topic title must be treated as real, edited content. A lingering
      // `titleUnedited: true` makes XMind clear the text when the node is edited.
      expect(hasTitleUnedited(content)).toBe(false)
    } finally {
      rmSync(runDir, { recursive: true, force: true })
    }
  })
})

describe('stripTitleUnedited', () => {
  it('removes the titleUnedited key at every depth', () => {
    const input = [
      {
        class: 'sheet',
        title: 'Sheet',
        rootTopic: {
          title: 'Root',
          titleUnedited: true,
          children: {
            attached: [
              { title: 'Child', titleUnedited: true, summaries: [] },
            ],
          },
        },
      },
    ]

    expect(hasTitleUnedited(stripTitleUnedited(input))).toBe(false)
  })

  it('preserves all other keys and values', () => {
    const result = stripTitleUnedited({
      id: 'abc',
      title: 'Keep me',
      titleUnedited: true,
      structureClass: 'org.xmind.ui.logic.right',
    })

    expect(result).toEqual({
      id: 'abc',
      title: 'Keep me',
      structureClass: 'org.xmind.ui.logic.right',
    })
  })

  it('does not mutate its input', () => {
    const input = { title: 'Root', titleUnedited: true }
    stripTitleUnedited(input)
    expect(input).toEqual({ title: 'Root', titleUnedited: true })
  })
})
