import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runSkill } from '../../lib/pipeline/runDriver.mjs'
import { createGitOrigin } from '../author/fixtures/gitOrigin.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const PLAN_FIXTURES = join(HERE, '..', 'inputs', 'fixtures')
const BIND_FIXTURE = join(HERE, '..', 'bind', 'fixtures', 'valid-bind-map.json')

function copyPlan(dir) {
  const dest = join(dir, 'qa_plan_final.md')
  copyFileSync(join(PLAN_FIXTURES, 'qa_plan_with_scenario-26.md'), dest)
  return dest
}

describe('runSkill WorktreeError', () => {
  let mainRoot
  let origin

  beforeEach(() => {
    mainRoot = mkdtempSync(join(tmpdir(), 'qa-wdio-worktree-exit-'))
    origin = createGitOrigin()
  })

  afterEach(() => {
    rmSync(mainRoot, { recursive: true, force: true })
    rmSync(origin.sandbox, { recursive: true, force: true })
  })

  it('exits 3 with the WorktreeError message when the worktree path equals origin', async () => {
    const env = {
      ...process.env,
      QA_SKILLS_MAIN_ROOT: mainRoot,
      WEB_DOSSIER_ROOT: origin.originRoot,
      QA_WDIO_WORKTREE: origin.originRoot,
      VITEST: 'true',
      TEST_SPAWN_OUTPUT_MODE: '',
    }
    const first = await runSkill({
      argv: [
        'BCED-5250',
        '--qa-plan', copyPlan(mainRoot),
        '--automation-user', 'eligible',
        '--ineligible-user', 'hidden',
        '--bind-map', BIND_FIXTURE,
      ],
      env,
    })
    expect(first.exitCode).toBe(5)

    const second = await runSkill({
      argv: ['BCED-5250', '--resume', '--run-id', first.runId, '--approve-plan'],
      env,
    })
    expect(second.exitCode).toBe(3)
    expect(second.stderr).toMatch(/WEB_DOSSIER_ROOT|origin checkout/)
    expect(second.stderr).toContain(origin.originRoot)
  })
})
