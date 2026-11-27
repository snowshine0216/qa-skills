import { execFile } from 'node:child_process'
import { chmod, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { afterEach, describe, expect, it } from 'vitest'

import { NODE_TIMEOUT_MS } from '../../../test-support/childTimeouts.mjs'

const execFileAsync = promisify(execFile)
const testDir = dirname(fileURLToPath(import.meta.url))
const cli = resolve(testDir, '../cli/serve.mjs')
const workspaces = []

afterEach(async () => {
  const { rm } = await import('node:fs/promises')
  await Promise.all(workspaces.splice(0).map((path) => rm(path, { recursive: true, force: true })))
})

async function fixture({ providerProxy, accountProxies = {}, claudeConfigDir } = {}) {
  const home = await mkdtemp(join(tmpdir(), 'magpie-serve-test-'))
  workspaces.push(home)
  const settingsDir = claudeConfigDir ? join(home, claudeConfigDir) : join(home, '.claude')
  const pilotDir = join(home, '.config', 'qa-skills-magpie-pilot', 'magpie')
  const binDir = join(home, 'bin')
  const capture = join(home, 'capture.json')
  await Promise.all([
    mkdir(settingsDir, { recursive: true }),
    mkdir(pilotDir, { recursive: true }),
    mkdir(binDir, { recursive: true }),
  ])
  await writeFile(
    join(settingsDir, 'settings.json'),
    JSON.stringify({ env: { HTTPS_PROXY: 'http://direct.example.test:8080' } }),
  )
  await writeFile(
    join(pilotDir, 'providers.json'),
    JSON.stringify({
      providers: [
        {
          id: 'claude',
          proxy: providerProxy ?? 'http://direct.example.test:8080/',
          accountProxies,
        },
      ],
    }),
  )
  const fakeMagpie = join(binDir, 'magpie')
  await writeFile(
    fakeMagpie,
    `#!/usr/bin/env node
import { writeFileSync } from 'node:fs'
const fields = ['XDG_CONFIG_HOME', 'XDG_CACHE_HOME', 'MAGPIE_ADDR', 'MAGPIE_NO_STATS', 'CLAUDE_CODE_EXPERIMENTAL_CODE_MODE']
writeFileSync(process.env.FAKE_MAGPIE_CAPTURE, JSON.stringify({ args: process.argv.slice(2), env: Object.fromEntries(fields.map((key) => [key, process.env[key]])) }))
if (process.env.FAKE_MAGPIE_SIGNAL) process.kill(process.pid, process.env.FAKE_MAGPIE_SIGNAL)
process.exit(Number(process.env.FAKE_MAGPIE_EXIT ?? 0))
`,
  )
  await chmod(fakeMagpie, 0o755)
  return {
    home,
    capture,
    env: {
      HOME: home,
      PATH: `${binDir}:${process.env.PATH}`,
      FAKE_MAGPIE_CAPTURE: capture,
      ...(claudeConfigDir ? { CLAUDE_CONFIG_DIR: settingsDir } : {}),
    },
  }
}

async function run(args, env) {
  return execFileAsync(process.execPath, [cli, ...args], {
    env,
    timeout: NODE_TIMEOUT_MS,
  }).catch((error) => error)
}

describe('Magpie pilot gateway launcher', () => {
  it('launches only after proxy preflight with isolated settings and Code Mode', async () => {
    const input = await fixture({
      accountProxies: {
        'work@example.test': 'http://direct.example.test:8080',
        'sibling@example.test': 'http://direct.example.test:8080/',
      },
    })

    const result = await run([], input.env)
    const capture = JSON.parse(await readFile(input.capture, 'utf8'))

    expect(result.stderr).toBe('')
    expect(capture).toEqual({
      args: ['serve'],
      env: {
        XDG_CONFIG_HOME: join(input.home, '.config', 'qa-skills-magpie-pilot'),
        XDG_CACHE_HOME: join(input.home, '.cache', 'qa-skills-magpie-pilot'),
        MAGPIE_ADDR: '127.0.0.1:3445',
        MAGPIE_NO_STATS: '1',
        CLAUDE_CODE_EXPERIMENTAL_CODE_MODE: '1',
      },
    })
  })

  it('uses CLAUDE_CONFIG_DIR when supplied', async () => {
    const input = await fixture({ claudeConfigDir: 'custom-claude' })
    const result = await run([], input.env)

    expect(result.stderr).toBe('')
    expect(JSON.parse(await readFile(input.capture, 'utf8')).args).toEqual(['serve'])
  })

  it('opens Magpie Desktop with the same isolated launch environment', async () => {
    const input = await fixture()
    const result = await run(['--desktop'], input.env)
    const capture = JSON.parse(await readFile(input.capture, 'utf8'))

    expect(result.stderr).toBe('')
    expect(capture.args).toEqual([])
    expect(capture.env).toMatchObject({
      XDG_CONFIG_HOME: join(input.home, '.config', 'qa-skills-magpie-pilot'),
      XDG_CACHE_HOME: join(input.home, '.cache', 'qa-skills-magpie-pilot'),
      MAGPIE_ADDR: '127.0.0.1:3445',
      MAGPIE_NO_STATS: '1',
      CLAUDE_CODE_EXPERIMENTAL_CODE_MODE: '1',
    })
  })

  it('rejects desktop launch on proxy drift before Magpie runs', async () => {
    const input = await fixture({ providerProxy: 'http://drift.example.test:8080' })
    const error = await run(['--desktop'], input.env)

    expect(error.code).toBe(2)
    expect(error.stderr).toBe('Magpie pilot gateway preflight failed\n')
    await expect(readFile(input.capture, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it.each([
    { providerProxy: 'http://drift.example.test:8080' },
    { accountProxies: { 'drift@example.test': 'http://drift.example.test:8080' } },
  ])('rejects proxy drift before Magpie runs', async (options) => {
    const input = await fixture(options)
    const error = await run([], input.env)

    expect(error.code).toBe(2)
    expect(error.stderr).toBe('Magpie pilot gateway preflight failed\n')
    await expect(readFile(input.capture, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('reports source file failures without printing paths or values', async () => {
    const input = await fixture()
    const { rm } = await import('node:fs/promises')
    await rm(join(input.home, '.claude', 'settings.json'))
    const error = await run([], input.env)

    expect(error.code).toBe(2)
    expect(error.stderr).toBe('Magpie pilot gateway preflight failed\n')
    expect(error.stderr).not.toContain(input.home)
  })

  it('refuses unsupported flags before Magpie runs', async () => {
    const input = await fixture()
    const error = await run(['--other'], input.env)

    expect(error.code).toBe(2)
    expect(error.stderr).toBe('Usage: serve.mjs [--desktop]\n')
    await expect(readFile(input.capture, 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('propagates the Magpie exit code', async () => {
    const input = await fixture()
    const error = await run([], { ...input.env, FAKE_MAGPIE_EXIT: '7' })

    expect(error.code).toBe(7)
  })

  it('propagates the Magpie terminating signal', async () => {
    const input = await fixture()
    const error = await run([], { ...input.env, FAKE_MAGPIE_SIGNAL: 'SIGTERM' })

    expect(error.signal).toBe('SIGTERM')
  })
})
