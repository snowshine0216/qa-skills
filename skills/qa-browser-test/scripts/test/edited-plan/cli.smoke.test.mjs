import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { BASH_TIMEOUT_MS, NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const CLI = resolve(import.meta.dirname, '../../runEditedPlan.mjs')
const RUN_SH = resolve(import.meta.dirname, '../../run.sh')

describe('edited-plan CLI smoke', () => {
  let runDir
  beforeEach(() => {
    runDir = mkdtempSync(join(tmpdir(), 'edited-plan-cli-'))
    mkdirSync(join(runDir, 'test_progress', 'shards'), { recursive: true })
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ pw_session_name: 'qa-smoke' }))
    writeFileSync(join(runDir, 'test_progress', 'shards', 'library-01.md'), `### scenario-smoke — smoke\n**Setup:**\n1. [ ] Open.\n**Checks:**\n- [ ] Visible.\n**Notes:** none.\n`)
  })
  afterEach(() => rmSync(runDir, { recursive: true, force: true }))

  it('runs the real Node prepare CLI and prints one spawn manifest', { timeout: 25_000 }, () => {
    const result = spawnSync(process.execPath, [CLI, 'prepare', runDir, '--shard', 'library-01.md'], {
      encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    })
    expect(result.status).toBe(0)
    expect(result.stdout).toMatch(/^SPAWN_MANIFEST: /m)
    const manifestPath = result.stdout.match(/^SPAWN_MANIFEST: (.+)$/m)[1]
    expect(JSON.parse(readFileSync(manifestPath, 'utf8')).requests).toHaveLength(1)
  })

  it('routes through run.sh before the legacy pipeline is loaded', () => {
    const result = spawnSync('bash', [RUN_SH, 'edited-plan', runDir, '--shard', 'library-01.md'], {
      encoding: 'utf8', timeout: BASH_TIMEOUT_MS,
    })
    expect(result.status).toBe(0)
    expect(result.stdout).toMatch(/^SPAWN_MANIFEST: /m)
  }, 65_000)
})
