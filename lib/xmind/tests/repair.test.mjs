import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseXMindMarkToXMindFile } from '@markxmind/markxmind-core'
import { repairXMind } from '../repair.mjs'

const dirs = []
afterEach(() => dirs.splice(0).forEach(dir => rmSync(dir, { recursive: true, force: true })))

describe('XMind repair lineage', () => {
  it('records a derived repair without changing source provenance', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'xmind-repair-'))
    dirs.push(dir)
    const replacementPath = join(dir, 'replacement.xmind')
    const outputDir = join(dir, 'derived')
    await writeFile(replacementPath, Buffer.from(await parseXMindMarkToXMindFile('Root\n- Repaired\n')))
    const source = { artifact_id: 'source:a@v1', content_sha256: 'a'.repeat(64) }

    const result = await repairXMind({ source, replacementPath, outputDir, approvedBy: 'qa-owner' })

    expect(result).toMatchObject({
      status: 'repaired', repairs: 'source:a@v1', original_source_sha256: 'a'.repeat(64),
      approved_by: 'qa-owner',
    })
    expect(result.replacement_sha256).not.toBe(source.content_sha256)
    expect(JSON.parse(readFileSync(join(outputDir, 'repair.json'), 'utf8'))).toEqual(result)
  })

  it('requires an absolute replacement path and named approver', async () => {
    await expect(repairXMind({
      source: { artifact_id: 'a', content_sha256: 'b'.repeat(64) },
      replacementPath: 'relative.xmind', outputDir: '/tmp/derived', approvedBy: '',
    })).rejects.toThrow('absolute replacement path')
  })
})
