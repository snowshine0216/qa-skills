import { expect, test } from 'vitest'
import { spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { setup, request } from '../../../../../lib/q4-workflow/tests/readiness/workflow/fixtures/register.mjs'
import { started, eventRequest } from '../../../../../lib/q4-workflow/tests/readiness/workflow/fixtures/observation.mjs'

const entry = fileURLToPath(new URL('../../run.mjs', import.meta.url))
test('invalid JSON reports usage exit 1', () => {
  const deps = setup()
  try {
    const input = join(deps.root, 'bad.json'); writeFileSync(input, '{')
    const child = spawnSync(process.execPath, [entry, 'record', '--input', input, '--fixture-root', join(deps.root, 'store')],
      { cwd: deps.root, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(child.status).toBe(1)
    expect(JSON.parse(child.stdout).error).toBe('INVALID_JSON_INPUT')
  } finally { deps.cleanup() }
}, NODE_TIMEOUT_MS + 5000)
test('cutoff without explicit clock reports dependency exit 2', async () => {
  const deps = setup()
  try {
    const detail = await started(deps)
    const input = join(deps.root, 'event.json'); writeFileSync(input, JSON.stringify(eventRequest(detail, { type: 'cutoff', actualAt: '2026-10-30T11:00:00+08:00' }, 8)))
    const child = spawnSync(process.execPath, [entry, 'event', '--input', input, '--fixture-root', deps.root],
      { cwd: deps.root, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(child.status).toBe(2)
    expect(JSON.parse(child.stdout).error).toBe('MISSING_DEPENDENCY')
  } finally { deps.cleanup() }
}, NODE_TIMEOUT_MS + 5000)
test('inaccessible fixture store location reports persistence exit 3', () => {
  const deps = setup()
  try {
    const input = join(deps.root, 'input.json'); writeFileSync(input, JSON.stringify(request()))
    const child = spawnSync(process.execPath, [entry, 'record', '--input', input, '--fixture-root', input],
      { cwd: deps.root, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(child.status).toBe(3)
    expect(JSON.parse(child.stdout).save.verified).toBe(false)
  } finally { deps.cleanup() }
}, NODE_TIMEOUT_MS + 5000)
