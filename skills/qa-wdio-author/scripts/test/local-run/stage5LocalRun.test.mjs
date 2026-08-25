import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createGitOrigin } from '../author/fixtures/gitOrigin.mjs'
import { readSpy, writeStage5Stubs } from './fixtures/stubBinaries.mjs'
import { haltThenApprove, lifecycle, materializeResume, readJson } from './fixtures/pipeline.mjs'

describe('Stage 5 local_run pipeline (A3, A4)', () => {
  let mainRoot
  let origin

  beforeEach(() => {
    mainRoot = mkdtempSync(join(tmpdir(), 'qa-wdio-s5-local-'))
    origin = createGitOrigin()
  })

  afterEach(() => {
    rmSync(mainRoot, { recursive: true, force: true })
    rmSync(origin.sandbox, { recursive: true, force: true })
  })

  it('A3: four 👉✅ exits 3, does not start pr or ci_job, does not halt', async () => {
    const stubs = writeStage5Stubs(mainRoot, { wdio: { checks: 4, exitCode: 0 } })
    const { first, second, env } = await haltThenApprove({ mainRoot, origin, stubs })
    expect(second.exitCode).toBe(0)
    expect(second.stdout).toContain('SPAWN_MANIFEST:')

    const closed = await materializeResume({ runId: first.runId, env })
    expect(closed.exitCode).toBe(3)
    expect(closed.stderr).not.toContain('HALT_REASON:')
    expect(closed.stderr).toContain('[BCED-5250_05]')

    const task = readJson(join(first.runDir, 'task.json'))
    expect(task.stages.local_run.status).toBe('failed')
    expect(task.stages.pr.status).toBe('pending')
    expect(task.stages.ci_job.status).toBe('pending')
    expect(task.stages.ci_run.status).toBe('pending')
    expect(task.stages.finalize.status).toBe('pending')
    expect(readJson(join(first.runDir, 'run.json')).finalized_at).toBeNull()
    expect(existsSync(join(first.runDir, 'pr.json'))).toBe(false)

    const cost = lifecycle(first.runDir)
    expect(cost).toContain('local_run:start:open')
    expect(cost).toContain('local_run:end:fail')
    expect(cost.some((entry) => entry.startsWith('pr:'))).toBe(false)
    expect(cost.some((entry) => entry.startsWith('ci_job:'))).toBe(false)

    expect(readSpy(stubs.gitSpy)).toEqual([])
    expect(readSpy(stubs.ghSpy)).toEqual([])
    expect(readFileSync(join(first.runDir, 'local-run-command.txt'), 'utf8')).toContain('HEADLESS=1')
  })

  it('A3: WDIO exit 1 exits 3 and leaves later stages pending', async () => {
    const stubs = writeStage5Stubs(mainRoot, { wdio: { checks: 5, exitCode: 1 } })
    const { first, env } = await haltThenApprove({ mainRoot, origin, stubs })
    const closed = await materializeResume({ runId: first.runId, env })
    expect(closed.exitCode).toBe(3)
    expect(closed.stderr).not.toContain('HALT_REASON:')
    const task = readJson(join(first.runDir, 'task.json'))
    expect(task.stages.local_run.status).toBe('failed')
    expect(task.stages.pr.status).toBe('pending')
  })

  it('A4: receipt and spy argv match the local-green command', async () => {
    const stubs = writeStage5Stubs(mainRoot, { wdio: { checks: 5, exitCode: 0 } })
    const { first, env } = await haltThenApprove({ mainRoot, origin, stubs })
    await materializeResume({ runId: first.runId, env })

    const receipt = readFileSync(join(first.runDir, 'local-run-command.txt'), 'utf8')
    expect(receipt).toContain('HEADLESS=1 npm run regression --')
    expect(receipt).toContain('--xml=specs/regression/config/ItemInfo_Description.config.xml')
    expect(receipt).toContain('--params.credentials.username=eligible')
    expect(receipt).toMatch(/--params\.credentials\.password=\s*$/m)
    expect(receipt).not.toContain('--tcList')
    expect(receipt).not.toMatch(/spectre/i)
    expect(receipt).not.toMatch(/password=\S/)

    const spy = readSpy(stubs.wdioSpy)
    expect(spy.length).toBeGreaterThan(0)
    expect(spy[0].cwd.endsWith('tests/wdio')).toBe(true)
    expect(spy[0].HEADLESS).toBe('1')
    const argv = spy[0].argv.join(' ')
    expect(argv).toContain('regression')
    expect(argv).toContain('--xml=specs/regression/config/ItemInfo_Description.config.xml')
    expect(argv).toContain('--params.credentials.username=eligible')
    expect(argv).toMatch(/--params\.credentials\.password=(?:\s|$)/)
    expect(argv).not.toContain('--tcList')
  })
})
