import { test, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { setup } from '../../../../../lib/q4-workflow/tests/reporting/weekly/fixtures/accepted-preview.mjs'

const entry = fileURLToPath(new URL('../../entry.mjs', import.meta.url))
test.each([
  ['usage', [], null, 1],
  ['invalid input JSON', ['start', '--input'], '{broken', 1],
  ['bad schema', ['start', '--input'], JSON.stringify({ apiVersion: 'unsupported', permitted: true }), 1],
  ['input read failure', ['start', '--input'], null, 3],
])('public CLI returns typed exit for %s', async (_, prefix, content, exitCode) => {
  const f = await setup()
  try {
    const directory = join(f.root, 'inputs'); mkdirSync(directory)
    const path = join(directory, 'request.json')
    if (content !== null) writeFileSync(path, content)
    const args = prefix.length ? [...prefix, path, '--fixture-root', f.root] : []
    const result = spawnSync(process.execPath, [entry, ...args], { cwd: directory,
      encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(result.status, result.stderr).toBe(exitCode)
    expect(JSON.parse(result.stdout.trim())).toMatchObject({ exitCode, save: { verified: false } })
  } finally { f.cleanup() }
}, 25000)
