import { expect, test } from 'vitest'
import { spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { setup } from '../../../../../lib/q4-workflow/tests/goals/fixtures/inventory.mjs'
const entrypoint = fileURLToPath(new URL('../../run.mjs', import.meta.url))

test.each([
  ['inherited operation', ['constructor'], 'INVALID_OPERATION'],
  ['inherited flag', ['read', '--toString', 'value'], 'INVALID_OPTIONS'],
  ['missing input', ['read'], 'INVALID_OPTIONS'],
  ['conflicting store roots', ['read', '--input', 'input.json', '--fixture-root', '/a', '--main-root', '/b'], 'INVALID_OPTIONS'],
])('%s returns one typed usage result without process traceback', (_, args, error) => {
  const result = spawnSync(process.execPath, [entrypoint, ...args], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
  expect(result.status).toBe(1)
  expect(JSON.parse(result.stdout)).toMatchObject({ exitCode: 1, error, save: { verified: false } })
  expect(result.stderr).toBe('')
}, NODE_TIMEOUT_MS + 5000)

test('malformed provided JSON produces a typed error without echoing sensitive input text', () => {
  const { root, cleanup } = setup()
  try {
    const input = join(root, 'malformed.txt'); writeFileSync(input, '{"password":"fixture-sensitive-sentinel",')
    const result = spawnSync(process.execPath, [entrypoint, 'import', '--input', input, '--fixture-root', join(root, 'cli-store')],
      { cwd: root, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(result.status).toBe(1)
    expect(JSON.parse(result.stdout)).toMatchObject({ error: 'INVALID_JSON_INPUT', save: { verified: false } })
    expect(result.stdout + result.stderr).not.toContain('fixture-sensitive-sentinel')
  } finally { cleanup() }
}, NODE_TIMEOUT_MS + 5000)
