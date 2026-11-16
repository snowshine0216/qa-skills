import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, expect, test } from 'vitest'
import { BASH_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { parseResultsBlock } from '../../../../../lib/ai-qa/resultsBlock.mjs'
import { authorizationDigest } from '../../lib/validation/planApproval.mjs'

// `run.sh pr-body` finalizes work/PR.md with the ai-qa/v1 block. Synthetic run dir; no GitHub call.
const runScript = fileURLToPath(new URL('../../run.sh', import.meta.url))
const SPEC = 'tests/wdio/specs/feature/example.spec.js'
const DIGEST = `sha256:${'c'.repeat(64)}`
const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

const authorization = {
  source_revision: 'e'.repeat(40), spec_paths: [SPEC], config_path: '',
  declared_changes: [{ path: SPEC, action: 'modify' }],
  selected_cases: [{ id: 'TC00001_01', procedure: { steps: [{ action: 'Open', expected: 'Opens' }] } }],
}
const plan = { version: 'qa-wdio-fix-plan/v1', authorization, approval: { approved: true, approved_at: '2026-10-27T13:45:00Z',
  authorization_digest: authorizationDigest(authorization), human_plan_sha256: DIGEST, reuse_digest: DIGEST } }
const scan = { ok: true, base: 'f'.repeat(40), findings: [{ flag: 'wait_or_sleep_added', path: SPEC }],
  safetyScan: { kind: 'safety-scan', candidateRevision: 'd'.repeat(40), flags: ['wait_or_sleep_added'],
    scannerVersion: 'diff-scan/2', patchDigest: DIGEST } }

function runDir({ prose = '## Description\n\nFixture prose.\n', scanResult = scan } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'fix-pr-body-'))
  roots.push(root)
  const dir = join(root, 'output', 'qa-wdio-fix-jobs', 'Fixture_Job_WDIO')
  mkdirSync(join(dir, 'work'), { recursive: true })
  writeFileSync(join(dir, 'work', 'fix_plan.json'), JSON.stringify(plan))
  writeFileSync(join(dir, 'work', 'safety_scan.json'), JSON.stringify(scanResult))
  if (prose !== null) writeFileSync(join(dir, 'work', 'PR.md'), prose)
  return dir
}
const prBody = (dir, extra = []) => spawnSync('bash', [runScript, 'pr-body', '--run-dir', dir, '--job', 'Fixture_Job_WDIO',
  '--build', '409', '--scan', join(dir, 'work', 'safety_scan.json'), ...extra], { encoding: 'utf8', timeout: BASH_TIMEOUT_MS })

test('pr-body writes the ai-qa/v1 block into work/PR.md, keeps the prose, and is idempotent', () => {
  const dir = runDir()
  const result = prBody(dir, ['--tc-not-fixed', 'TC00002_02=product defect QAC-0002', '--jenkins',
    'https://ci.example.test/job/Fixture_Job_WDIO/410/'])
  expect(result.status, result.stderr).toBe(0)
  const body = readFileSync(join(dir, 'work', 'PR.md'), 'utf8')
  expect(body.startsWith('## Description\n\nFixture prose.')).toBe(true)
  expect(parseResultsBlock(body)).toMatchObject({ state: 'valid', job: 'Fixture_Job_WDIO', build: 409,
    tcsFixed: ['TC00001_01'], tcsNotFixed: [{ id: 'TC00002_02', reason: 'product defect QAC-0002' }],
    runDir: 'output/qa-wdio-fix-jobs/Fixture_Job_WDIO', approval: { approved: true },
    risky: [{ flag: 'wait_or_sleep_added', path: SPEC, approved: false }] })
  expect(JSON.parse(result.stdout)).toMatchObject({ ok: true, body: join(dir, 'work', 'PR.md') })
  expect(prBody(dir, ['--tc-not-fixed', 'TC00002_02=product defect QAC-0002', '--jenkins',
    'https://ci.example.test/job/Fixture_Job_WDIO/410/']).status).toBe(0)
  expect(readFileSync(join(dir, 'work', 'PR.md'), 'utf8')).toBe(body)
}, 3 * BASH_TIMEOUT_MS)

test('pr-body refuses without prose, without a passing scan, or when the block would not parse', () => {
  const missing = prBody(runDir({ prose: null }))
  expect(missing.status).toBe(3)
  expect(JSON.parse(missing.stdout).errors.join('\n')).toMatch(/PR\.md/)
  const refused = prBody(runDir({ scanResult: { ok: false, errors: ['empty patch'] } }))
  expect(refused.status).toBe(3)
  expect(JSON.parse(refused.stdout).errors.join('\n')).toMatch(/safety scan/)
  const dir = runDir({ prose: 'Prose.\n\n~~~ai-qa\n{}\n~~~\n' })
  const malformed = prBody(dir)
  expect(malformed.status).toBe(3)
  expect(JSON.parse(malformed.stdout).errors.join('\n')).toMatch(/multiple-blocks/)
  expect(readFileSync(join(dir, 'work', 'PR.md'), 'utf8')).toBe('Prose.\n\n~~~ai-qa\n{}\n~~~\n')
}, 4 * BASH_TIMEOUT_MS)

test('pr-body without its required options prints usage and exits 1', () => {
  const result = spawnSync('bash', [runScript, 'pr-body', '--run-dir', '/tmp/x'], { encoding: 'utf8', timeout: BASH_TIMEOUT_MS })
  expect(result.status).toBe(1)
  expect(result.stderr).toMatch(/Usage: pr-body/)
}, 2 * BASH_TIMEOUT_MS)
