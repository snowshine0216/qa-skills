import { test, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BASH_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { setup, request } from '../../../../../lib/q4-workflow/tests/reporting/weekly/fixtures/accepted-preview.mjs'

const root = fileURLToPath(new URL('../../../../../', import.meta.url))
test('linked skill frontmatter and actual bin invocation expose source-bound authoring pause', async () => {
  const f = await setup()
  try {
    const skill = readFileSync(join(root, 'skills/weekly-alignment/SKILL.md'), 'utf8')
    expect(skill).toContain('disable-model-invocation: true')
    expect(skill).toContain('command: bash skills/weekly-alignment/scripts/run.sh')
    const inputs = join(f.root, 'inputs'); mkdirSync(inputs)
    const input = join(inputs, 'request.json'); writeFileSync(input, JSON.stringify(request(f.inventoryRef)))
    const result = spawnSync('bash', [join(root, 'bin/qa-skills'), 'run', 'weekly-alignment',
      'start', '--input', input, '--fixture-root', f.root], { cwd: inputs, encoding: 'utf8',
      timeout: BASH_TIMEOUT_MS, env: { ...process.env, QA_SKILLS_TELEMETRY: 'off' } })
    expect(result.status, result.stderr).toBe(0)
    expect(result.stdout).toContain('SPAWN_MANIFEST: ')
    expect(JSON.parse(result.stdout.trim().split('\n').at(-1))).toMatchObject({ exitCode: 0, status: 'awaiting-authoring' })
  } finally { f.cleanup() }
}, 65000)
