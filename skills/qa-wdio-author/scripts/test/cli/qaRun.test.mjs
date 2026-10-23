import { afterEach, beforeEach, expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { seedQaRun } from '../inputs/fixtures/qaRun.mjs'

let root
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'qa-run-cli-')) })
afterEach(() => rmSync(root, { recursive: true, force: true }))

it('public CLI accepts --qa-run and refuses unapproved source rows', () => {
  const fixture = seedQaRun(root, { approve: '' })
  const result = spawnSync(process.execPath, ['skills/qa-wdio-author/scripts/run.mjs',
    fixture.feature, '--qa-run', fixture.qaRun, '--automation-user', 'eligible'],
  { encoding: 'utf8', env: { ...process.env, QA_SKILLS_MAIN_ROOT: root }, timeout: NODE_TIMEOUT_MS })
  expect(result.status, result.stderr).toBe(5)
  const output = `${result.stdout}\n${result.stderr}`
  expect(output).toContain('HALT_REASON: inputs-unconfirmed')
  const runs = join(root, 'output/qa-wdio-author', fixture.feature, 'runs')
  const halt = readFileSync(join(runs, readdirSync(runs)[0], 'halt_inputs.md'), 'utf8')
  expect(halt).toContain('no approved actionable automation rows')
  const metadata = JSON.parse(readFileSync(join(runs, readdirSync(runs)[0], 'run.json'), 'utf8'))
  expect(metadata.contract_schema_version).toBe('wdio-author-contract/v2')
  expect(readFileSync(fixture.resultsPath, 'utf8')).toBe(fixture.results)
})

it('public CLI rejects ambiguous old and new input flags', () => {
  const result = spawnSync(process.execPath, ['skills/qa-wdio-author/scripts/run.mjs', 'BCIN-8171',
    '--qa-run', root, '--qa-plan', join(root, 'qa_plan_final.md')],
  { encoding: 'utf8', env: { ...process.env, QA_SKILLS_MAIN_ROOT: root }, timeout: NODE_TIMEOUT_MS })
  expect(result.status).toBe(1)
  expect(result.stderr).toContain('mutually exclusive')
})
