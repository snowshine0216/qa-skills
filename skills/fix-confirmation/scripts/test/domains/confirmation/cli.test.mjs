import { expect, test } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { input, hash, target } from './fixtures.mjs'

const invoke = (args, env = {}) => spawnSync('bash', ['bin/qa-skills', 'run', 'fix-confirmation', ...args], {
  cwd: resolve('.'), encoding: 'utf8', timeout: 10000, env: { ...process.env, QA_SKILLS_TELEMETRY: 'off', ...env } })
const output = result => JSON.parse(result.stdout.trim().split('\n').at(-1))

test('repository dispatcher discovers manual skill, forwards paths with spaces and saves pending closeout', () => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'fc-cli-'))
  try {
    const path = join(root, 'supplied input.json')
    writeFileSync(path, JSON.stringify({ input: input(), observations: Object.fromEntries(input().checks.map(check => {
      const content = 'Sanitized ' + check.id
      return [check.id, { status: 'pass', observed: 'Prompt succeeds', target,
        evidence: [{ content, sanitized: true, sha256: hash(content), target }] }]
    })) }))
    const result = invoke(['--input', path, '--fixture-root', root])
    expect(result.status).toBe(0)
    expect(output(result)).toMatchObject({ verdict: 'confirmed', review: { state: 'pending' }, save: { verified: true } })
    const list = spawnSync('bash', ['bin/qa-skills', 'list'], { encoding: 'utf8', timeout: 10000 })
    expect(list.stdout).toContain('fix-confirmation')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('dispatcher preserves usage, dependency and execution exits with structured states', () => {
  const usage = invoke(['--unknown'])
  expect(usage.status).toBe(1)
  expect(output(usage)).toMatchObject({ exitCode: 1, verdict: null })
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'fc-cli-'))
  try {
    const path = join(root, 'input.json')
    writeFileSync(path, JSON.stringify({ input: input() }))
    const dependency = invoke(['--input', path, '--fixture-root', root])
    expect(dependency.status).toBe(2)
    expect(output(dependency)).toMatchObject({ exitCode: 2, verdict: null })
    writeFileSync(path, JSON.stringify({ input: input(), observations: { repro: { status: 'invalid' } } }))
    const failure = invoke(['--input', path, '--fixture-root', root])
    expect(failure.status).toBe(3)
    expect(output(failure)).toMatchObject({ exitCode: 3, save: { verified: false } })
  } finally { rmSync(root, { recursive: true, force: true }) }
})
