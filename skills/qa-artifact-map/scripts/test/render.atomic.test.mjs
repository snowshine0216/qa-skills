import { describe, expect, it } from 'vitest'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildWorkbook, writeWorkbookAtomic } from '../lib/render.mjs'
import { legendRows, mapRows, summary, writeAndReopen } from './renderFixtures.mjs'

describe('writeWorkbookAtomic', () => {
  it('writes a workbook that reopens with the same sheet names and header rows', async () => {
    const workbook = buildWorkbook({ legendRows, mapRows, summary })
    const dir = mkdtempSync(join(tmpdir(), 'qa-artifact-map-render-'))
    try {
      const destPath = join(dir, 'artifact_map_TEST-1.xlsx')

      const reopened = await writeAndReopen(workbook, destPath)

      expect(reopened.worksheets.map((ws) => ws.name)).toEqual([
        'Stage Legend',
        'Artifact Map',
        'Run Summary',
      ])
      const artifactMap = reopened.getWorksheet('Artifact Map')
      const cell = artifactMap.getRow(2).getCell(4)
      expect(cell.value).toMatchObject({
        text: 'phase2/source_family.json',
        hyperlink: 'phase2/source_family.json',
      })
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('leaves no stray .tmp file behind on success', async () => {
    const workbook = buildWorkbook({ legendRows, mapRows, summary })
    const dir = mkdtempSync(join(tmpdir(), 'qa-artifact-map-render-'))
    try {
      const destPath = join(dir, 'artifact_map_TEST-2.xlsx')

      await writeWorkbookAtomic(workbook, destPath)

      const entries = readdirSync(dir)
      expect(entries).toEqual(['artifact_map_TEST-2.xlsx'])
      expect(entries.some((name) => name.endsWith('.tmp'))).toBe(false)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
