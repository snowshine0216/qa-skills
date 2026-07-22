import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync, statSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadRegistry, saveRegistry } from '../lib/environment/profileRegistry.mjs'

let tmpDir
beforeEach(() => { tmpDir = mkdtempSync(join(tmpdir(), 'profileReg-')) })
afterEach(() => { rmSync(tmpDir, { recursive: true, force: true }) })

describe('profileRegistry — loadRegistry', () => {
  it('returns an empty registry when the file does not exist', async () => {
    const path = join(tmpDir, 'missing.json')
    const result = await loadRegistry(path)
    expect(result).toEqual({ version: 1, default_profile: null, profiles: {} })
  })

  it('parses a valid JSON registry', async () => {
    const path = join(tmpDir, 'registry.json')
    writeFileSync(path, JSON.stringify({
      version: 1,
      default_profile: 'admin-shared',
      profiles: { 'admin-shared': { role: 'library', project: 'Tut' } },
    }))
    const result = await loadRegistry(path)
    expect(result.default_profile).toBe('admin-shared')
    expect(result.profiles['admin-shared'].project).toBe('Tut')
  })

  it('treats a malformed file as empty and does not throw', async () => {
    const path = join(tmpDir, 'bad.json')
    writeFileSync(path, '{ not valid json')
    const result = await loadRegistry(path)
    expect(result).toEqual({ version: 1, default_profile: null, profiles: {} })
  })
})

describe('profileRegistry — saveRegistry', () => {
  it('writes the registry file with mode 0600', async () => {
    const dir = join(tmpDir, 'nested', 'qa-browser-test')
    const path = join(dir, 'profiles.json')
    await saveRegistry(path, {
      version: 1,
      default_profile: 'p',
      profiles: { p: { role: 'library' } },
    })
    const stats = statSync(path)
    expect(stats.mode & 0o777).toBe(0o600)
  })

  it('creates parent directories with mode 0700', async () => {
    const dir = join(tmpDir, 'deep', 'qa-browser-test')
    const path = join(dir, 'profiles.json')
    await saveRegistry(path, { version: 1, default_profile: null, profiles: {} })
    const stats = statSync(dir)
    expect(stats.mode & 0o777).toBe(0o700)
  })

  it('round-trips values through loadRegistry', async () => {
    const path = join(tmpDir, 'profiles.json')
    const input = { version: 1, default_profile: 'a', profiles: { a: { role: 'library', project: 'T' } } }
    await saveRegistry(path, input)
    const reloaded = await loadRegistry(path)
    expect(reloaded).toEqual(input)
  })

  it('leaves no temp file behind on success', async () => {
    const path = join(tmpDir, 'profiles.json')
    await saveRegistry(path, { version: 1, default_profile: null, profiles: {} })
    const entries = readdirSync(tmpDir)
    expect(entries.filter((e) => e.endsWith('.tmp'))).toEqual([])
  })
})
