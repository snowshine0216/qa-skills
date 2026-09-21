import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runSkill } from '../../lib/pipeline/runDriver.mjs'
import { loadContractFixture } from '../contract/loadFixture.mjs'
import { createGitOrigin, seedHookStatusInstaller } from '../author/fixtures/gitOrigin.mjs'
import {
  DECLARED_BIND_MAP,
  pipelineEnv,
  proseArgv,
  throughAnalyze,
} from '../pipeline/throughAnalyze.mjs'

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))
const PROSE_DRAFT = loadContractFixture('prose-shape')

describe('Stage 2 first-wins clash on invalid --bind-map', () => {
  let mainRoot
  let origin

  beforeEach(() => {
    mainRoot = mkdtempSync(join(tmpdir(), 'qa-wdio-s2-first-wins-'))
    origin = createGitOrigin()
    seedHookStatusInstaller(origin.originRoot)
  })

  afterEach(() => {
    rmSync(mainRoot, { recursive: true, force: true })
    rmSync(origin.sandbox, { recursive: true, force: true })
  })

  const envFor = () => pipelineEnv({ mainRoot, origin })

  it('exits 1 on resume with a different invalid bind-map and leaves bind complete', async () => {
    const halted = await throughAnalyze({
      runSkill,
      argv: proseArgv(mainRoot),
      env: envFor(),
      draft: PROSE_DRAFT,
    })
    expect(halted.exitCode).toBe(5)
    const first = await runSkill({
      argv: [
        'FEAT-SYN',
        '--resume',
        '--run-id', halted.runId,
        '--approve-plan',
        '--bind-map', DECLARED_BIND_MAP,
      ],
      env: envFor(),
    })
    expect(first.exitCode).toBe(0)
    const bad = join(mainRoot, 'typo.json')
    writeFileSync(bad, '{')
    const second = await runSkill({
      argv: ['FEAT-SYN', '--resume', '--run-id', halted.runId, '--bind-map', bad],
      env: envFor(),
    })
    expect(second.exitCode).toBe(1)
    expect(second.stderr).toMatch(/--bind-map/)
    expect(second.stderr).toMatch(/first persisted value wins/i)
    const task = readJson(join(halted.runDir, 'task.json'))
    expect(task.bind_map).toBe(DECLARED_BIND_MAP)
    expect(task.stages.bind.status).toBe('completed')
    expect(existsSync(join(halted.runDir, 'bind_map.json'))).toBe(true)
  })
})
