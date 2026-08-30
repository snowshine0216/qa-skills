import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { aliasV5Draft, V5_PHASE4B_ALIAS } from '../../lib/generator/aliasV5Draft.mjs'

const dirs = []
const tempDir = () => {
  const dir = mkdtempSync(join(tmpdir(), 'qpo-alias-v5-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true })
})

function write(path, text) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, text)
}

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

const INTACT = '# Intact v5 plan\nfull coverage draft\n'
const STUMP = '# trunc'

describe('aliasV5Draft', () => {
  it('overwrites a truncated dest from the intact root final and then unlinks the root final', async () => {
    const runDir = tempDir()
    write(join(runDir, 'qa_plan_final.md'), INTACT)
    write(join(runDir, V5_PHASE4B_ALIAS), STUMP)

    await aliasV5Draft({ featureId: 'ALIAS-TRUNC', runDir })

    const dest = readFileSync(join(runDir, V5_PHASE4B_ALIAS), 'utf8')
    expect(dest).toBe(INTACT)
    expect(dest).not.toBe(STUMP)
    expect(existsSync(join(runDir, 'qa_plan_final.md'))).toBe(false)
  })

  it('creates the dest on first alias, unlinks the root final, and stamps latest_draft_path', async () => {
    const runDir = tempDir()
    write(join(runDir, 'qa_plan_final.md'), INTACT)

    await aliasV5Draft({ featureId: 'ALIAS-FIRST', runDir })

    expect(readFileSync(join(runDir, V5_PHASE4B_ALIAS), 'utf8')).toBe(INTACT)
    expect(existsSync(join(runDir, 'qa_plan_final.md'))).toBe(false)
    const task = readJson(join(runDir, 'task.json'))
    expect(task.latest_draft_path).toBe('drafts/qa_plan_phase4b_r1.md')
    expect(task.latest_draft_phase).toBe('phase4b')
    expect(task.phase4b_round).toBe(0)
  })

  it('keeps a complete dest when the root final is already gone', async () => {
    const runDir = tempDir()
    write(join(runDir, V5_PHASE4B_ALIAS), INTACT)

    await expect(aliasV5Draft({ featureId: 'ALIAS-KEEP', runDir })).resolves.toBeUndefined()

    expect(readFileSync(join(runDir, V5_PHASE4B_ALIAS), 'utf8')).toBe(INTACT)
    const task = readJson(join(runDir, 'task.json'))
    expect(task.latest_draft_path).toBe('drafts/qa_plan_phase4b_r1.md')
    expect(task.latest_draft_phase).toBe('phase4b')
    expect(task.phase4b_round).toBe(0)
  })

  it('throws when both the v5 source and dest are missing', async () => {
    const runDir = tempDir()
    await expect(aliasV5Draft({ featureId: 'ALIAS-MISSING', runDir }))
      .rejects.toThrow('missing v5 plan to alias for Phase 4.5')
  })

  it('strips a trailing ## Usage section from the dest and still unlinks the root final', async () => {
    const runDir = tempDir()
    const withUsage = `${INTACT}\n## Usage\n\n- input_tokens: 0\n`
    write(join(runDir, 'qa_plan_final.md'), withUsage)

    await aliasV5Draft({ featureId: 'ALIAS-USAGE', runDir })

    const dest = readFileSync(join(runDir, V5_PHASE4B_ALIAS), 'utf8')
    expect(dest).toBe(INTACT)
    expect(dest).not.toMatch(/^##\s+Usage\s*$/m)
    expect(existsSync(join(runDir, 'qa_plan_final.md'))).toBe(false)
    const task = readJson(join(runDir, 'task.json'))
    expect(task.phase4b_round).toBe(0)
  })
})
