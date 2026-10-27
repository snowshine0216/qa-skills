import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runSkill } from '../../lib/pipeline/runDriver.mjs'
import { headBranch } from '../../lib/contract/paths.mjs'
import { createGitOrigin } from '../author/fixtures/gitOrigin.mjs'
import { cloneJson, loadContractFixture } from '../contract/loadFixture.mjs'
import { historicalInput } from './historicalInput.mjs'
import { writeDraft } from '../analyze/writeDraft.mjs'
import { writeReuseEvidence } from '../analyze/writeReuseEvidence.mjs'
import { isSpawnStdout } from './throughAnalyze.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const PLAN_FIXTURES = join(HERE, '..', 'inputs', 'fixtures')
const BIND_FIXTURE = join(HERE, '..', 'bind', 'fixtures', 'valid-bind-map.json')
const FEATURE = 'BCED-5250'

function copyPlan(dir) {
  const dest = join(dir, 'qa_plan_final.md')
  copyFileSync(join(PLAN_FIXTURES, 'qa_plan_with_scenario-26.md'), dest)
  return dest
}

function contractFor(feature) {
  const contract = cloneJson(loadContractFixture('tc-shape'))
  const head = headBranch({ feature, suiteSlug: contract.suite_slug })
  return { ...contract, head, ci: { ...contract.ci, head } }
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
        FEATURE,
        '--qa-plan', copyPlan(mainRoot),
        '--automation-user', 'eligible',
        '--ineligible-user', 'hidden',
        '--bind-map', BIND_FIXTURE,
        '--legacy-plan',
      ],
      env,
    })
    expect(isSpawnStdout(first)).toBe(true)
    const contract = contractFor(FEATURE)
    await historicalInput(first.runDir, contract.version)
    await writeDraft(first.runDir, contract)
    await writeReuseEvidence(first.runDir, origin.originRoot, contract)

    const halted = await runSkill({
      argv: [FEATURE, '--resume', '--run-id', first.runId],
      env,
    })
    expect(halted.exitCode).toBe(5)

    const second = await runSkill({
      argv: [FEATURE, '--resume', '--run-id', first.runId, '--approve-plan'],
      env,
    })
    expect(second.exitCode).toBe(3)
    expect(second.stderr).toMatch(/WEB_DOSSIER_ROOT|origin checkout/)
    expect(second.stderr).toContain(origin.originRoot)
  })
})
