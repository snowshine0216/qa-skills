import { it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { createEvidenceStore } from '../../../../../../lib/q4-workflow/evidence/store.mjs'
import { request, temporaryStore } from './fixtures.mjs'

const ROOT = fileURLToPath(new URL('../../../../../../', import.meta.url))
const ENTRY = fileURLToPath(new URL('../../../intake.mjs', import.meta.url))

it.each(['repository', 'outside'])('walks the real offline CLI and fresh-process replay from %s cwd', {
  timeout: 2 * NODE_TIMEOUT_MS + 5000,
}, async location => {
  const { root } = temporaryStore()
  try {
    const path = join(root, 'input.json')
    writeFileSync(path, JSON.stringify({ request: request() }))
    const cwd = location === 'repository' ? ROOT : root
    const first = spawnSync(process.execPath, [ENTRY, '--input', path, '--fixture-root', root],
      { cwd, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(first.error).toBeUndefined()
    expect(first.status).toBe(0)
    const result = JSON.parse(first.stdout)
    expect(result).toMatchObject({ lifecycle: 'paused', verdict: null, save: { verified: true } })
    const replay = spawnSync(process.execPath, [ENTRY, '--input', path, '--fixture-root', root],
      { cwd, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(replay.status).toBe(0)
    expect(JSON.parse(replay.stdout).revisionId).toBe(result.revisionId)
    const saved = await createEvidenceStore({ fixtureRoot: join(root, 'records') }).read(result.intakeId)
    expect(saved.history).toHaveLength(1)
    expect(saved.snapshot.input.symptom).toBe('Prompt fails')
    expect(saved.snapshot.sources[0].retained.sha256).toMatch(/^[a-f0-9]{64}$/)
  } finally { rmSync(root, { recursive: true, force: true }) }
})
