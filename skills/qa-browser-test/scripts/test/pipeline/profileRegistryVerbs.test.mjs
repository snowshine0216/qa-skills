// Unit tests for pipeline/profileRegistryVerbs.mjs — the --profiles-list and
// --profiles-delete verbs, extracted from stageDispatch's main. Real temp
// registry files, no mocks: loadRegistry/saveRegistry are the I/O boundary and
// the point of these verbs is what lands on disk.
//
// Path precedence is covered in registryPathPrecedence.test.mjs.

import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, rmSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runProfileRegistryVerb } from '../../lib/pipeline/profileRegistryVerbs.mjs'

const dirs = []
function registryFile(contents) {
  const dir = mkdtempSync(join(tmpdir(), 'qbt-profile-verbs-'))
  dirs.push(dir)
  const path = join(dir, 'profiles.json')
  writeFileSync(path, JSON.stringify(contents, null, 2))
  return path
}

function captureStdout(run) {
  const written = []
  const original = process.stdout.write
  process.stdout.write = (chunk) => { written.push(String(chunk)); return true }
  return run().finally(() => { process.stdout.write = original }).then(() => written.join(''))
}

afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }) })

const REGISTRY = {
  version: 1,
  default_profile: 'alpha',
  profiles: { alpha: { library_url: 'https://a' }, beta: { library_url: 'https://b' } },
}

describe('runProfileRegistryVerb', () => {
  it('reports false when neither verb was selected, so main continues to the stage flow', async () => {
    expect(await runProfileRegistryVerb({ stage: 'execution', runDir: '/r' })).toBe(false)
  })

  it('prints the registry as indented JSON for --profiles-list', async () => {
    const path = registryFile(REGISTRY)
    const out = await captureStdout(() =>
      runProfileRegistryVerb({ profilesListMode: true, profileRegistry: path }))
    expect(JSON.parse(out)).toEqual(REGISTRY)
    expect(out.endsWith('\n')).toBe(true)
  })

  it('reports true for --profiles-list, so main returns without needing a stage or runDir', async () => {
    const path = registryFile(REGISTRY)
    const handled = await captureStdout(() => {
      // The return value is what main branches on; capture it alongside stdout.
      return runProfileRegistryVerb({ profilesListMode: true, profileRegistry: path })
        .then((r) => { expect(r).toBe(true) })
    })
    expect(handled).toContain('alpha')
  })

  it('removes the named profile and persists the rest for --profiles-delete', async () => {
    const path = registryFile(REGISTRY)
    const out = await captureStdout(() =>
      runProfileRegistryVerb({ profilesDeleteMode: 'beta', profileRegistry: path }))
    expect(out).toBe('Deleted profile: beta\n')

    const persisted = JSON.parse(readFileSync(path, 'utf8'))
    expect(Object.keys(persisted.profiles)).toEqual(['alpha'])
    expect(persisted.default_profile).toBe('alpha')
  })

  it('takes the list path before the delete path when opts somehow select both', async () => {
    // List is checked first, and it does not write. That ordering is what keeps a
    // malformed invocation from deleting a profile as a side effect of listing.
    const path = registryFile(REGISTRY)
    await captureStdout(() =>
      runProfileRegistryVerb({ profilesListMode: true, profilesDeleteMode: 'beta', profileRegistry: path }))
    expect(Object.keys(JSON.parse(readFileSync(path, 'utf8')).profiles).sort()).toEqual(['alpha', 'beta'])
  })

  it('creates the registry file when deleting against a path that does not exist yet', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'qbt-profile-verbs-'))
    dirs.push(dir)
    const path = join(dir, 'nested', 'profiles.json')
    expect(existsSync(path)).toBe(false)
    await captureStdout(() => runProfileRegistryVerb({ profilesDeleteMode: 'ghost', profileRegistry: path }))
    expect(JSON.parse(readFileSync(path, 'utf8')).profiles).toEqual({})
  })
})
