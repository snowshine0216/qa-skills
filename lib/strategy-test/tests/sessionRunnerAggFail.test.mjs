// lib/strategy-test/tests/sessionRunnerAggFail.test.mjs
// Isolated module-mock test for the aggExit !== 0 failure path.
// Lives in a separate file to avoid vi.mock hoisting affecting the
// happy-path integration tests in sessionRunner.test.mjs.
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtemp, rm, readFile, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

// Mock costRecordingCli so that 'aggregate' returns non-zero; all other
// subcommands (init, start, end) delegate to the real implementation.
vi.mock('../costRecordingCli.mjs', async (importOriginal) => {
  const mod = await importOriginal()
  return {
    ...mod,
    runStrategyTestCostCli: vi.fn(async (args, opts) => {
      if (args[0] === 'aggregate') return 1
      return mod.runStrategyTestCostCli(args, opts)
    }),
  }
})

import { beginRun, captureFinding, finalizeRun } from '../sessionRunner.mjs'

const execFileP = promisify(execFile)

async function initRepoFixture(repoRoot) {
  await execFileP('git', ['init', '-q'], { cwd: repoRoot })
  await execFileP('git', ['config', 'user.email', 'test@example.com'], { cwd: repoRoot })
  await execFileP('git', ['config', 'user.name', 'Test'], { cwd: repoRoot })
  await execFileP('git', ['config', 'commit.gpgsign', 'false'], { cwd: repoRoot })
  await mkdir(join(repoRoot, 'skills/strategy-test/drafts'), { recursive: true })
  await mkdir(join(repoRoot, 'skills/strategy-test/domain-skills/bi-web'), { recursive: true })
  await writeFile(join(repoRoot, 'skills/strategy-test/SKILL.md'),
    `# strategy-test\n\n## Topic map\n\n### By workflow\n\n### By surface\n\n- \`domain-skills/bi-web/README.md\` — BI Web\n\n### By UI mechanic\n\n### Benchmarks\n`, 'utf8')
  await writeFile(join(repoRoot, 'skills/strategy-test/domain-skills/bi-web/README.md'),
    'Purpose: BI Web\nRelated:\n\n', 'utf8')
  await execFileP('git', ['add', '.'], { cwd: repoRoot })
  await execFileP('git', ['commit', '-q', '-m', 'init'], { cwd: repoRoot })
}

describe('finalizeRun — aggExit non-zero persists finalize_failed', () => {
  let repoRoot, runsRoot, runDir

  beforeEach(async () => {
    repoRoot = await mkdtemp(join(tmpdir(), 'st-aggfail-repo-'))
    runsRoot = await mkdtemp(join(tmpdir(), 'st-aggfail-runs-'))
    await initRepoFixture(repoRoot)
    const r = await beginRun({ runId: 'aggfail', runsRoot, repoRoot })
    runDir = r.runDir
    await captureFinding({ runDir, payload: {
      captured_at: '2026-04-23T10:42:00Z', type: 'workflow', surface: 'bi-web',
      proposed_destination: 'domain-skills/bi-web/prompt-editor.md',
      evidence: 'e', finding: 'Durable finding for aggExit failure test.', snippet: 's', why: 'w',
    } })
  })

  afterEach(async () => {
    await rm(repoRoot, { recursive: true, force: true })
    await rm(runsRoot, { recursive: true, force: true })
  })

  it('throws FINALIZE_INCOMPLETE with staged_files and promoted_findings, and writes finalize_failed to run_state.json', async () => {
    const err = await finalizeRun({ runDir, repoRoot }).catch((e) => e)

    expect(err.code).toBe('FINALIZE_INCOMPLETE')
    expect(err.staged_files).toContain('skills/strategy-test/domain-skills/bi-web/prompt-editor.md')
    expect(err.promoted_findings).toBe(3) // prompt-editor.md + parent README.md + SKILL.md

    const state = JSON.parse(await readFile(join(runDir, 'run_state.json'), 'utf8'))
    expect(state.status).toBe('finalize_failed')
  })
})
