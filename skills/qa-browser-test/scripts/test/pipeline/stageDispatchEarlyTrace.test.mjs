import { describe, it, expect, afterEach } from 'vitest'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const CLI = join(HERE, '..', '..', 'lib', 'pipeline', 'runStage.mjs')
const dirs = []

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const runBrokenStage = (runDir) => {
  try {
    execFileSync(process.execPath, [CLI, 'init', runDir], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
      timeout: NODE_TIMEOUT_MS,
    })
  } catch (error) {
    return { status: error.status, stderr: String(error.stderr ?? '') }
  }
  return { status: 0, stderr: '' }
}

describe('stage dispatch traces failures before state is available', () => {
  it('records a failed init stage when task.json cannot be parsed', () => {
    const runDir = mkdtempSync(join(tmpdir(), 'qbt-early-trace-'))
    dirs.push(runDir)
    writeFileSync(join(runDir, 'task.json'), '{ broken json')
    writeFileSync(join(runDir, 'run.json'), JSON.stringify({ run_id: 'BCIN-1' }))

    const result = runBrokenStage(runDir)

    expect(result.status).not.toBe(0)
    expect(result.stderr).toContain('JSON')
    expect(existsSync(join(runDir, 'trace.jsonl'))).toBe(true)
    const rows = readFileSync(join(runDir, 'trace.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    expect(rows.filter((row) => row.kind === 'stage').map((row) => row.lifecycle)).toEqual(['open', 'fail'])
    expect(rows.find((row) => row.kind === 'stage' && row.lifecycle === 'fail')?.error).toContain('JSON')
  })
})
