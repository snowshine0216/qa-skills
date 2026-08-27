/**
 * Subprocess smoke test for envParserCli.mjs — verifies the shell export file is
 * correctly populated when invoked with a realistic flag set.
 */

import { describe, it, expect } from 'vitest'
import { spawnResilient } from '../../../../../test-support/spawnResilient.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseCliArgs } from '../../lib/environment/envParserCli.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const CLI_PATH = resolve(SCRIPT_DIR, '../../lib/environment/envParserCli.mjs')
const NODE = process.execPath

function runCli(args, env = {}) {
  const scratch = mkdtempSync(join(tmpdir(), 'env-cli-'))
  const exportPath = join(scratch, 'env.sh')
  // Strip QA_* env vars that could leak from the host and make tests flaky.
  const cleaned = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !k.startsWith('QA_')),
  )
  const result = spawnResilient(NODE, [CLI_PATH, ...args, '--write-exports', exportPath], {
    env: { ...cleaned, ...env },
    encoding: 'utf8',
    timeout: NODE_TIMEOUT_MS,
  })
  let exports = null
  if (result.status === 0) {
    exports = readFileSync(exportPath, 'utf8')
  }
  rmSync(scratch, { recursive: true, force: true })
  return { result, exports }
}

describe('envParserCli', () => {
  it('writes QA_BROWSER_ENVS_JSON and password exports for a valid BCIN-2681 shape', { timeout: 45000 }, () => {
    const { result, exports } = runCli([
      '--library-url', 'https://lib.com/MicroStrategyLibrary',
      '--library-user', 'admin=mstr1:123456',
      '--library-user', 'user2=u2:pw2',
      '--webstation-url', 'https://ws.com/apps/admin-modeling',
      '--shared-user', 'admin=mstr1:sharedpass',
    ])
    expect(result.status).toBe(0)
    expect(exports).toContain(`export QA_BROWSER_ENVS_JSON='`)
    expect(exports).toContain(`export QA_LIBRARY_ADMIN_PASS='123456'`)
    expect(exports).toContain(`export QA_LIBRARY_USER2_PASS='pw2'`)
    expect(exports).toContain(`export QA_WEBSTATION_ADMIN_PASS='sharedpass'`)
    expect(exports).toContain(`export QA_LIBRARY_DEFAULT_URL='https://lib.com/MicroStrategyLibrary'`)
    // The JSON should NOT contain raw passwords
    const envsJsonLine = exports.split('\n').find(l => l.startsWith('export QA_BROWSER_ENVS_JSON='))
    expect(envsJsonLine).not.toContain('123456')
    expect(envsJsonLine).not.toContain('sharedpass')
  })

  it('exits non-zero on missing library URL', { timeout: 45000 }, () => {
    const { result } = runCli([
      '--library-user', 'admin=u:p',
    ])
    expect(result.status).not.toBe(0)
    expect(result.stderr).toContain('Missing library URL')
  })

  it('exits non-zero on invalid slot name', { timeout: 45000 }, () => {
    const { result } = runCli([
      '--library-url', 'https://x.com',
      '--library-user', 'Admin=u:p',
    ])
    expect(result.status).not.toBe(0)
    expect(result.stderr).toContain('invalid slot name')
  })

  it('exits non-zero on explicit default= form', { timeout: 45000 }, () => {
    const { result } = runCli([
      '--library-url', 'default=https://x.com',
      '--library-user', 'u:p',
    ])
    expect(result.status).not.toBe(0)
    expect(result.stderr).toContain('default')
  })

  it('shell-escapes quotes in passwords safely', { timeout: 45000 }, () => {
    const { result, exports } = runCli([
      '--library-url', 'https://x.com',
      '--library-user', `admin=user:it's-ok`,
    ])
    expect(result.status).toBe(0)
    // Single quote must be rendered as '\''
    expect(exports).toContain(`export QA_LIBRARY_ADMIN_PASS='it'\\''s-ok'`)
  })
})

describe('envParserCli — profile flags', () => {
  it('extracts profile-related flags into opts.profiles', () => {
    const opts = parseCliArgs([
      '--library-url', 'https://x/MicroStrategyLibrary',
      '--library-user', 'u:p',
      '--profile', 'admin-shared',
      '--profile-registry', '/tmp/reg.json',
      '--profile-project', 'admin-shared=My Project',
      '--profile-supporting', 'admin-shared=DS:dataset:/Public/',
    ])
    expect(opts.profiles).toBeDefined()
    expect(opts.profiles.cliDefault).toBe('admin-shared')
    expect(opts.profiles.registryPath).toBe('/tmp/reg.json')
    expect(opts.profiles.overrides['admin-shared']).toEqual({ project: 'My Project' })
    expect(opts.profiles.supporting['admin-shared']).toEqual([
      { name: 'DS', type: 'dataset', location: '/Public/' },
    ])
  })

  it('defaults registryPath to ~/.qa-skills/qa-browser-test/profiles.json when unset', () => {
    const opts = parseCliArgs([
      '--library-url', 'https://x/MicroStrategyLibrary',
      '--library-user', 'u:p',
    ])
    expect(opts.profiles.registryPath).toMatch(/\.qa-skills\/qa-browser-test\/profiles\.json$/)
  })
})

describe('envParserCli — profile subcommands', () => {
  it('sets profilesListMode when --profiles-list is passed', () => {
    const opts = parseCliArgs(['--profiles-list'])
    expect(opts.profilesListMode).toBe(true)
  })

  it('sets profilesDeleteMode to the given name when --profiles-delete is passed', () => {
    const opts = parseCliArgs(['--profiles-delete', 'foo'])
    expect(opts.profilesDeleteMode).toBe('foo')
  })
})
