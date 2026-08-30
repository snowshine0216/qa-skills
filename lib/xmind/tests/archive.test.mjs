import { describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import JSZip from 'jszip'
import { inspectXMindArchive } from '../archive.mjs'
import { DEFAULT_XMIND_LIMITS } from '../limits.mjs'

const ARCHIVE_SOURCE_PATH = fileURLToPath(new URL('../archive.mjs', import.meta.url))
const ARCHIVE_SOURCE = readFileSync(ARCHIVE_SOURCE_PATH, 'utf8')

function importWithJszipBlocked(moduleUrl) {
  const dir = mkdtempSync(join(tmpdir(), 'jszip-block-'))
  writeFileSync(join(dir, 'blocker.mjs'), `export async function resolve(specifier, context, nextResolve) {
  if (specifier === 'jszip') {
    const error = new Error("Cannot find package 'jszip'")
    error.code = 'ERR_MODULE_NOT_FOUND'
    throw error
  }
  return nextResolve(specifier, context)
}
`)
  writeFileSync(join(dir, 'register.mjs'), `import { register } from 'node:module'
register('./blocker.mjs', import.meta.url)
`)
  try {
    return spawnSync(process.execPath, [
      '--import', pathToFileURL(join(dir, 'register.mjs')).href,
      '--input-type=module',
      '--eval',
      `await import(${JSON.stringify(moduleUrl)})`,
    ], { encoding: 'utf8', timeout: 30_000 })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const archive = async entries => {
  const zip = new JSZip()
  for (const [name, value] of Object.entries(entries)) zip.file(name, value)
  return zip.generateAsync({ type: 'nodebuffer', platform: 'UNIX' })
}

describe('shared XMind archive inspection', () => {
  it('preserves the established security limits', () => {
    expect(DEFAULT_XMIND_LIMITS).toEqual({
      maxCompressedBytes: 25 * 1024 * 1024,
      maxUncompressedBytes: 100 * 1024 * 1024,
      maxEntries: 2000,
      maxPathSegments: 8,
      maxConvertedBytes: 2 * 1024 * 1024,
    })
  })

  it('accepts Zen JSON and legacy XML representations', async () => {
    const zen = await inspectXMindArchive({ bytes: await archive({ 'content.json': '[]' }) })
    const legacy = await inspectXMindArchive({ bytes: await archive({ 'content.xml': '<xmap-content/>' }) })

    expect(zen).toMatchObject({ ok: true, representation: 'zen-json' })
    expect(legacy).toMatchObject({ ok: true, representation: 'legacy-xml' })
  })

  it('rejects traversal, nested archives, and symbolic links', async () => {
    const zip = new JSZip()
    zip.file('content.json', '[]')
    zip.file('../escape.txt', 'bad')
    zip.file('nested.zip', 'bad')
    zip.file('link', 'target', { unixPermissions: 0o120777 })
    const result = await inspectXMindArchive({
      bytes: await zip.generateAsync({ type: 'nodebuffer', platform: 'UNIX' }),
    })

    expect(result.errors.map(error => error.code)).toEqual(expect.arrayContaining([
      'traversal', 'nested-archive', 'symlink',
    ]))
  })

  it('rejects malformed bytes and a declared oversized archive', async () => {
    const malformed = await inspectXMindArchive({ bytes: Buffer.from('not zip') })
    const tooLarge = await inspectXMindArchive({
      bytes: await archive({ 'content.json': '[]' }), limits: { maxCompressedBytes: 4 },
    })

    expect(malformed.errors[0].code).toBe('malformed')
    expect(tooLarge.errors[0].code).toBe('too-large')
  })

  it('does not statically import jszip — loadZip dynamic-imports it', () => {
    expect(ARCHIVE_SOURCE).not.toMatch(/import\s+JSZip\s+from\s+['"]jszip['"]/)
    expect(ARCHIVE_SOURCE).toMatch(/await import\(['"]jszip['"]\)/)
  })

  it('can be imported when jszip is not resolvable', () => {
    const result = importWithJszipBlocked(pathToFileURL(ARCHIVE_SOURCE_PATH).href)
    expect(result.stderr).not.toMatch(/ERR_MODULE_NOT_FOUND/)
    expect(result.status).toBe(0)
  })
})
