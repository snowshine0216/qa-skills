import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import JSZip from 'jszip'
import { parseXMindMarkToXMindFile } from '@markxmind/markxmind-core'
import { convertXMindToMarkdown } from '../convert.mjs'

const dirs = []
const tempDir = () => {
  const dir = mkdtempSync(join(tmpdir(), 'shared-xmind-convert-'))
  dirs.push(dir)
  return dir
}
afterEach(() => dirs.splice(0).forEach(dir => rmSync(dir, { recursive: true, force: true })))

describe('shared XMind conversion', () => {
  it('converts a Zen XMind workbook to XMindMark', async () => {
    const dir = tempDir()
    const inputPath = join(dir, 'zen.xmind')
    const outputPath = join(dir, 'derived', 'zen.md')
    await writeFile(inputPath, Buffer.from(await parseXMindMarkToXMindFile('Root \n- Child \n')))

    const result = await convertXMindToMarkdown({ inputPath, outputPath })

    expect(result).toMatchObject({ status: 'usable', parser: 'markxmind' })
    expect(result.sha256).toMatch(/^[a-f0-9]{64}$/)
    expect(result.text).not.toMatch(/[ \t]+$/m)
    expect(existsSync(outputPath)).toBe(true)
  })

  it('falls back to the bounded legacy XML parser for XMind 8', async () => {
    const dir = tempDir()
    const zip = new JSZip()
    zip.file('content.xml', '<xmap-content><sheet><topic><title>Root</title><children><topics><topic><title>Child</title></topic></topics></children></topic></sheet></xmap-content>')
    const inputPath = join(dir, 'legacy.xmind')
    const outputPath = join(dir, 'legacy.md')
    await writeFile(inputPath, await zip.generateAsync({ type: 'nodebuffer' }))

    const result = await convertXMindToMarkdown({ inputPath, outputPath })

    expect(result).toMatchObject({ status: 'usable', parser: 'legacy-xml' })
    expect(result.text).toContain('Root')
    expect(result.text).toContain('- Child')
  })

  it('normalizes trailing whitespace before publishing derived Markdown', async () => {
    const dir = tempDir()
    const inputPath = join(dir, 'zen.xmind')
    const outputPath = join(dir, 'derived.md')
    const workerPath = join(dir, 'whitespace-worker.mjs')
    await writeFile(inputPath, Buffer.from(await parseXMindMarkToXMindFile('Root\n')))
    writeFileSync(workerPath, [
      "import { parentPort } from 'node:worker_threads'",
      "parentPort.postMessage({ ok: true, text: 'Root  \\n- Child \\t\\n', parser: 'fixture' })",
    ].join('\n'))

    const result = await convertXMindToMarkdown({ inputPath, outputPath, workerPathOverride: workerPath })

    expect(result).toMatchObject({ status: 'usable', text: 'Root\n- Child\n' })
  })

  it('terminates a hanging worker and never publishes output', async () => {
    const dir = tempDir()
    const inputPath = join(dir, 'zen.xmind')
    const outputPath = join(dir, 'derived.md')
    const workerPath = join(dir, 'hang.mjs')
    await writeFile(inputPath, Buffer.from(await parseXMindMarkToXMindFile('Root\n')))
    writeFileSync(workerPath, 'await new Promise(() => {})\n')

    const result = await convertXMindToMarkdown({
      inputPath, outputPath, timeoutMs: 50, workerPathOverride: workerPath,
    })

    expect(result).toMatchObject({ status: 'failed', error: { code: 'timeout' } })
    expect(existsSync(outputPath)).toBe(false)
  })

  it.each([
    ['malformed Zen JSON', 'content.json', '{broken'],
    ['malformed legacy XML', 'content.xml', '<xmap-content><broken/></xmap-content>'],
  ])('fails typed conversion for %s without publishing output', async (_name, entry, content) => {
    const dir = tempDir()
    const zip = new JSZip()
    zip.file(entry, content)
    const inputPath = join(dir, 'malformed.xmind')
    const outputPath = join(dir, 'malformed.md')
    await writeFile(inputPath, await zip.generateAsync({ type: 'nodebuffer' }))

    const result = await convertXMindToMarkdown({ inputPath, outputPath })

    expect(result).toMatchObject({ status: 'failed', error: { code: 'conversion-error' } })
    expect(existsSync(outputPath)).toBe(false)
  })
})
