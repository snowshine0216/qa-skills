import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, it } from 'vitest'
import { SMALL_BINARY_TIMEOUT_MS } from '../../../test-support/childTimeouts.mjs'

const root = resolve(import.meta.dirname, '../../..')
const retired = 'customer-defect-trends'

it('omits the retired skill from real CLI discovery and rejects invocation', () => {
  const home = mkdtempSync(join(tmpdir(), 'retirement-cli-'))
  const run = (args) => spawnSync('bash', ['bin/qa-skills', ...args], {
    cwd: root, encoding: 'utf8', timeout: 10000,
    env: { ...process.env, QA_SKILLS_HOME: home, QA_SKILLS_TELEMETRY: 'off' },
  })
  try {
    const listed = run(['list'])
    expect(listed.status).toBe(0)
    expect(listed.stdout).toContain('customer-defect-triage')
    expect(listed.stdout).not.toContain(retired)
    const invoked = run(['run', retired, '--help'])
    expect(invoked.status).not.toBe(0)
    expect(`${invoked.stdout}${invoked.stderr}`).toMatch(/unknown|unavailable|not found/i)
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
})


it('removes the three retired roles from all repository registries and migration metadata', () => {
  const names = ['assessment', 'introduction', 'overlay'].map((kind) => `${retired}-${kind}-drafter`)
  for (const [directory, suffix] of [
    ['.claude/agents', '.agent.md'], ['.github/agents', '.agent.md'], ['.codex/agents', '.toml'],
  ]) {
    for (const name of names) expect(existsSync(join(root, directory, `${name}${suffix}`))).toBe(false)
  }
  const migration = JSON.parse(readFileSync(join(root, '.codex/claude-agent-migration.json'), 'utf8'))
  expect(migration.generated_profiles.some((name) => name.startsWith(retired))).toBe(false)
})

it('removes retired browser registrations from both test runners', async () => {
  const { default: playwright } = await import('../../../playwright.config.mjs')
  const { default: vitest } = await import('../../../vitest.config.js')
  expect(JSON.stringify(playwright.projects)).not.toContain(retired)
  expect(JSON.stringify(vitest.test.exclude)).not.toContain(retired)
})


it('removes dedicated runtime and recovery roots with no compatibility facade', () => {
  for (const directory of [`skills/${retired}`, 'tools/cdt-recovery']) {
    expect(existsSync(join(root, directory)), directory).toBe(false)
  }
})

it('keeps surviving executable imports, copy sources and manifests independent of retired paths', () => {
  const tracked = execFileSync('git', ['ls-files', '-z'], {
    cwd: root, encoding: 'utf8', timeout: SMALL_BINARY_TIMEOUT_MS,
  }).split('\0')
  const production = tracked.filter((path) => /^(lib|skills|tools|scripts|bin|\.codex|\.github)\//.test(path))
    .filter((path) => !/(^|\/)(tests?|fixtures|__tests__)\//.test(path))
    .filter((path) => /\.(mjs|js|sh|json|toml)$/.test(path) || path === 'bin/qa-skills')
    .filter((path) => existsSync(join(root, path)))
  expect(production.length).toBeGreaterThan(100)
  const dependencies = production.filter((path) =>
    /(?:skills\/customer-defect-trends|tools\/cdt-recovery)\//.test(readFileSync(join(root, path), 'utf8')))
  expect(dependencies).toEqual([])
})
