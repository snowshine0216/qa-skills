import { it, expect } from 'vitest'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { BASH_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

const SCRIPT = new URL('../check_resume.sh', import.meta.url).pathname

function runCheckResume(runKey, runDir) {
  const result = spawnSync('bash', [SCRIPT, runKey, runDir], { timeout: BASH_TIMEOUT_MS, encoding: 'utf8' })
  const line = result.stdout.split('\n').find((entry) => entry.startsWith('REPORT_STATE='))
  return line ? line.split('=')[1] : null
}

it('returns FINAL_EXISTS when final report is present', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-analysis-resume-'))
  await writeFile(join(runDir, 'BCIN-5809_REPORT_FINAL.md'), '# Final\n')
  expect(runCheckResume('BCIN-5809', runDir)).toBe('FINAL_EXISTS')
  await rm(runDir, { recursive: true, force: true })
}, 65000)

it('returns DRAFT_EXISTS when draft exists without final', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-analysis-resume-'))
  await writeFile(join(runDir, 'BCIN-5809_REPORT_DRAFT.md'), '# Draft\n')
  expect(runCheckResume('BCIN-5809', runDir)).toBe('DRAFT_EXISTS')
  await rm(runDir, { recursive: true, force: true })
}, 65000)

it('returns CONTEXT_ONLY when route metadata exists without reports', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-analysis-resume-'))
  await mkdir(join(runDir, 'context'), { recursive: true })
  await writeFile(join(runDir, 'context', 'route_decision.json'), '{}\n')
  expect(runCheckResume('BCIN-5809', runDir)).toBe('CONTEXT_ONLY')
  await rm(runDir, { recursive: true, force: true })
}, 65000)

it('returns FRESH when no reporter artifacts exist', async () => {
  const runDir = await mkdtemp(join(tmpdir(), 'defects-analysis-resume-'))
  expect(runCheckResume('BCIN-5809', runDir)).toBe('FRESH')
  await rm(runDir, { recursive: true, force: true })
}, 65000)
