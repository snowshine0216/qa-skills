import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runSkill } from '../../lib/pipeline/runDriver.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const PLAN = join(HERE, '..', 'inputs', 'fixtures', 'qa_plan_with_scenario-26.md')
const BIND = join(HERE, 'fixtures', 'valid-bind-map.json')

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))

describe('Stage 2 first-wins clash on invalid --bind-map', () => {
  let mainRoot

  beforeEach(() => {
    mainRoot = mkdtempSync(join(tmpdir(), 'qa-wdio-s2-first-wins-'))
  })

  afterEach(() => {
    rmSync(mainRoot, { recursive: true, force: true })
  })

  const envFor = () => ({ ...process.env, QA_SKILLS_MAIN_ROOT: mainRoot })

  it('exits 1 on resume with a different invalid bind-map and leaves bind complete', async () => {
    const qaPlan = join(mainRoot, 'qa_plan_final.md')
    copyFileSync(PLAN, qaPlan)
    const first = await runSkill({
      argv: [
        'BCED-5250',
        '--qa-plan', qaPlan,
        '--automation-user', 'eligible',
        '--ineligible-user', 'hidden',
        '--bind-map', BIND,
      ],
      env: envFor(),
    })
    expect(first.exitCode).toBe(5)
    const bad = join(mainRoot, 'typo.json')
    writeFileSync(bad, '{')
    const second = await runSkill({
      argv: ['BCED-5250', '--resume', '--run-id', first.runId, '--bind-map', bad],
      env: envFor(),
    })
    expect(second.exitCode).toBe(1)
    expect(second.stderr).toMatch(/--bind-map/)
    expect(second.stderr).toMatch(/first persisted value wins/i)
    const task = readJson(join(first.runDir, 'task.json'))
    expect(task.bind_map).toBe(BIND)
    expect(task.stages.bind.status).toBe('completed')
    expect(existsSync(join(first.runDir, 'bind_map.json'))).toBe(true)
  })
})
