import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { readRegistryFile, registryPath, writeRegistryFile } from '../../lib/io/registryIo.mjs'
import { entry, registry } from '../rules/knownFixtures.mjs'

let root
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'ar-registry-')) })
afterEach(() => rmSync(root, { recursive: true, force: true }))

const put = (text) => {
  mkdirSync(dirname(registryPath(root)), { recursive: true })
  writeFileSync(registryPath(root), text)
}

describe('registryPath', () => {
  it('lives in the data root, never the repo', () => {
    expect(registryPath('/data')).toBe('/data/output/automation-review/registry/known-issues.json')
  })
})

describe('readRegistryFile', () => {
  it('a missing file is an empty registry', async () => {
    const out = await readRegistryFile(root)
    expect(out).toMatchObject({ ok: true, exists: false, path: registryPath(root) })
    expect(out.loaded.registry).toEqual({ apiVersion: 'qa-review-registry/v1', entries: [] })
  })

  it('a valid file is loaded and compiled', async () => {
    put(JSON.stringify(registry([entry()])))
    const out = await readRegistryFile(root)
    expect(out).toMatchObject({ ok: true, exists: true })
    expect(out.loaded.registry.entries.map((e) => e.id)).toEqual(['K-0001'])
  })

  it('an invalid file is an error naming the path', async () => {
    put(JSON.stringify(registry([entry({ status: 'maybe' })])))
    const out = await readRegistryFile(root)
    expect(out.ok).toBe(false)
    expect(out.errors[0]).toMatch(/^registry: entries\[0\] \(K-0001\)\.status/)
    expect(out.path).toBe(registryPath(root))
  })

  it('an unreadable path (a directory) throws: an environment error, not "empty"', async () => {
    mkdirSync(registryPath(root), { recursive: true })
    await expect(readRegistryFile(root)).rejects.toThrow()
  })
})

describe('writeRegistryFile', () => {
  it('writes atomically (no temp file left), 0600, and replaces the previous content', async () => {
    put(JSON.stringify(registry([entry()])))
    const next = registry([entry(), entry({ id: 'K-0002', reason: 'acceptable' })])
    const out = await writeRegistryFile(root, next)
    expect(out).toEqual({ ok: true, path: registryPath(root) })
    expect(JSON.parse(readFileSync(registryPath(root), 'utf8'))).toEqual(next)
    expect(readdirSync(dirname(registryPath(root)))).toEqual(['known-issues.json'])
    expect(statSync(registryPath(root)).mode & 0o777).toBe(0o600)
  })

  it('refuses an invalid registry and leaves the file untouched', async () => {
    const before = JSON.stringify(registry([entry()]))
    put(before)
    const out = await writeRegistryFile(root, registry([entry(), entry()]))
    expect(out.ok).toBe(false)
    expect(out.errors.join('\n')).toMatch(/duplicate id/)
    expect(readFileSync(registryPath(root), 'utf8')).toBe(before)
  })
})
