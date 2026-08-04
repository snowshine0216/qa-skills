import { createHash } from 'node:crypto'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { readEvalInventory } from '../lib/evalReader.mjs'

const roots = []
const freshRoot = () => {
  const root = mkdtempSync(join(tmpdir(), 'knowledge-dashboard-eval-'))
  roots.push(root)
  return root
}
const result = overrides => ({
  schema_version: 1,
  suite: 'all',
  passed: true,
  offline: true,
  network_attempts: [],
  mutations: [],
  suites: [{ suite: 'phase0', cases: [{ case_id: 'P0-one', passed: true }] }],
  ...overrides,
})
const writeRun = (root, runId, value = result()) => {
  const runRoot = join(root, runId)
  mkdirSync(runRoot, { recursive: true })
  const body = `${JSON.stringify(value, null, 2)}\n`
  writeFileSync(join(runRoot, 'result.json'), body)
  writeFileSync(join(runRoot, 'result-digest.txt'), createHash('sha256').update(body).digest('hex'))
  return runRoot
}

afterEach(() => roots.splice(0).forEach(root => {
  try { chmodSync(root, 0o700) } catch {}
  rmSync(root, { recursive: true, force: true })
}))

describe('optional evaluation inventory', () => {
  it('returns Not run for an absent evaluation root', async () => {
    const evaluationRoot = join(freshRoot(), 'absent')
    await expect(readEvalInventory({ evaluationRoot })).resolves.toEqual({
      state: 'not-run', runs: [], diagnostics: [],
    })
  })

  it('returns Not run for an empty root', async () => {
    await expect(readEvalInventory({ evaluationRoot: freshRoot() })).resolves.toEqual({
      state: 'not-run', runs: [], diagnostics: [],
    })
  })

  it('returns no-valid-runs when directories contain no result', async () => {
    const evaluationRoot = freshRoot()
    mkdirSync(join(evaluationRoot, 'unfinished'))
    const inventory = await readEvalInventory({ evaluationRoot })
    expect(inventory).toMatchObject({ state: 'no-valid-runs', runs: [] })
    expect(inventory.diagnostics).toEqual([expect.objectContaining({ run_id: 'unfinished', code: 'RESULT_MISSING' })])
  })

  it('lists a digest-verified supported run', async () => {
    const evaluationRoot = freshRoot()
    writeRun(evaluationRoot, 'run-1')
    const inventory = await readEvalInventory({ evaluationRoot })
    expect(inventory.state).toBe('ready')
    expect(inventory.diagnostics).toEqual([])
    expect(inventory.runs).toEqual([expect.objectContaining({ run_id: 'run-1', case_count: 1, passed_cases: 1 })])
  })

  it.each([
    ['malformed JSON', 'INVALID_JSON', root => writeFileSync(join(root, 'result.json'), '{')],
    ['unsupported schema', 'UNSUPPORTED_SCHEMA', root => {
      const body = `${JSON.stringify(result({ schema_version: 99 }))}\n`
      writeFileSync(join(root, 'result.json'), body)
      writeFileSync(join(root, 'result-digest.txt'), createHash('sha256').update(body).digest('hex'))
    }],
    ['digest mismatch', 'DIGEST_MISMATCH', root => {
      writeFileSync(join(root, 'result.json'), `${JSON.stringify(result())}\n`)
      writeFileSync(join(root, 'result-digest.txt'), '0'.repeat(64))
    }],
    ['malformed nested suites', 'INVALID_RESULT', root => {
      const body = `${JSON.stringify(result({ suites: [null] }))}\n`
      writeFileSync(join(root, 'result.json'), body)
      writeFileSync(join(root, 'result-digest.txt'), createHash('sha256').update(body).digest('hex'))
    }],
  ])('keeps %s visible as an invalid-run diagnostic', async (_name, code, mutate) => {
    const evaluationRoot = freshRoot()
    const runRoot = join(evaluationRoot, 'bad-run')
    mkdirSync(runRoot)
    mutate(runRoot)
    const inventory = await readEvalInventory({ evaluationRoot })
    expect(inventory.runs).toEqual([])
    expect(inventory.diagnostics).toEqual([expect.objectContaining({ run_id: 'bad-run', code })])
  })

  it('throws a typed error when the configured root is not readable as a directory', async () => {
    const evaluationRoot = join(freshRoot(), 'not-a-directory')
    writeFileSync(evaluationRoot, 'file')
    await expect(readEvalInventory({ evaluationRoot })).rejects.toThrow(/EVAL_ROOT_UNREADABLE/)
  })

  it('diagnoses a run directory whose name cannot be addressed by the API', async () => {
    const evaluationRoot = freshRoot()
    writeRun(evaluationRoot, 'run with spaces')
    const inventory = await readEvalInventory({ evaluationRoot })
    expect(inventory.runs).toEqual([])
    expect(inventory.diagnostics).toEqual([expect.objectContaining({ code: 'INVALID_RUN_ID' })])
  })

  it('rejects an oversized result before parsing it', async () => {
    const evaluationRoot = freshRoot()
    const runRoot = join(evaluationRoot, 'oversized')
    mkdirSync(runRoot)
    writeFileSync(join(runRoot, 'result.json'), 'x'.repeat(2 * 1024 * 1024 + 1))
    const inventory = await readEvalInventory({ evaluationRoot })
    expect(inventory.runs).toEqual([])
    expect(inventory.diagnostics).toEqual([expect.objectContaining({ code: 'RESULT_TOO_LARGE' })])
  })
})
