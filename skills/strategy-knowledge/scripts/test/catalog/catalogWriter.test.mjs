import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { writeCatalogAndIndex } from '../../lib/catalog/catalogWriter.mjs'

describe('writeCatalogAndIndex', () => {
  let dir
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'catalog-writer-'))
  })
  afterEach(() => { rmSync(dir, { recursive: true, force: true }) })

  it('writes _catalog.json and _index.md atomically from a catalog object', () => {
    const catalog = { content_hash: 'abc', entries: [] }
    writeCatalogAndIndex(dir, catalog)
    expect(existsSync(join(dir, '_catalog.json'))).toBe(true)
    expect(existsSync(join(dir, '_index.md'))).toBe(true)
    const parsed = JSON.parse(readFileSync(join(dir, '_catalog.json'), 'utf-8'))
    expect(parsed.content_hash).toBe('abc')
    const indexContent = readFileSync(join(dir, '_index.md'), 'utf-8')
    expect(indexContent.length).toBeGreaterThan(0)
    expect(indexContent).toContain('# Knowledge Index')
  })

  it('leaves no .tmp files behind after a successful write', () => {
    writeCatalogAndIndex(dir, { content_hash: 'xyz', entries: [] })
    expect(existsSync(join(dir, '_catalog.json.tmp'))).toBe(false)
    expect(existsSync(join(dir, '_index.md.tmp'))).toBe(false)
  })
})
