import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { runCli } from '../cli.mjs'

const TEST_DIR = dirname(fileURLToPath(import.meta.url))
const RUN_SCRIPT = resolve(TEST_DIR, '../run.sh')
const REPO_ROOT = resolve(TEST_DIR, '../../../..')
const QA_SKILLS_BIN = resolve(REPO_ROOT, 'bin/qa-skills')
const FIXTURE = resolve(TEST_DIR, 'fixtures/jira-pages.json')
const runSkill = (args, env = {}) =>
  spawnSync('bash', [RUN_SCRIPT, ...args], {
    encoding: 'utf8',
    env: { ...process.env, ...env },
    timeout: 10_000,
  })

const runThroughQaSkills = (env = {}) =>
  spawnSync('bash', [QA_SKILLS_BIN, 'run', 'customer-defect-triage'], {
    encoding: 'utf8',
    cwd: REPO_ROOT,
    env: { ...process.env, ...env },
    timeout: 10_000,
  })

describe('customer-defect-triage CLI', () => {
  it('rejects unsupported verbs as usage errors', () => {
    const result = runSkill(['unknown'])

    expect(result.status).toBe(1)
    expect(result.stderr).toContain("Unknown command 'unknown'")
    expect(result.stderr).toContain('Usage:')
  })

  it('prints help without loading credentials', () => {
    const result = runSkill(['--help'], {
      JIRA_BASE_URL: '',
      JIRA_EMAIL: '',
      JIRA_API_TOKEN: '',
    })

    expect(result.status).toBe(0)
    expect(result.stdout).toContain('customer-defect-triage')
    expect(result.stdout).toContain('require-gate')
  })

  it('rejects require-gate without a numeric stage', () => {
    const result = runSkill(['require-gate'])

    expect(result.status).toBe(1)
    expect(result.stderr).toContain('require-gate requires --stage <positive-integer>')
  })

  it('runs from the repository qa-skills dispatcher', () => {
    const home = mkdtempSync(resolve(tmpdir(), 'customer-defect-dispatch-'))

    const result = runThroughQaSkills({ QA_SKILLS_HOME: home })

    expect(result.status).toBe(0)
    expect(result.stdout).toContain('Running skill: customer-defect-triage')
    expect(result.stdout).toContain('Usage: customer-defect-triage')
  })
})

describe('customer-defect-triage CLI', () => {
  it('parses the explicit evidence and approver for gate writing', async () => {
    const writeGate = vi.fn(async () => ({ path: '/safe/gate-result.json' }))

    const result = await runCli([
      'write-gate', '--stage', '1', '--automated', 'A1,A2,A3,A4,A5',
      '--eyeball', 'E1,E2', '--decision', 'green', '--approved-by', 'xuyin',
    ], { home: () => '/safe', writeGate })

    expect(writeGate).toHaveBeenCalledWith({
      stage: 1,
      automatedIds: ['A1', 'A2', 'A3', 'A4', 'A5'],
      eyeballIds: ['E1', 'E2'],
      decision: 'green',
      approvedBy: 'xuyin',
      outputDir: '/safe/output/customer-defect-triage/gates/stage-1',
    })
    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain('Stage 1 gate written')
  })

  it('routes the active Stage 2 gate writer only to the append-only v7 manifest directory', async () => {
    const writeGate = vi.fn(async () => ({ path: '/safe/v7/gate-result.json' }))
    const result = await runCli([
      'write-gate', '--stage', '2', '--automated', 'A1,A2,A3,A4,A5',
      '--eyeball', 'E1,E2', '--decision', 'green', '--approved-by', 'xuyin',
    ], { home: () => '/safe', writeGate })
    expect(writeGate).toHaveBeenCalledWith(expect.objectContaining({
      stage: 2,
      outputDir: '/safe/output/customer-defect-triage/gates/stage-2/attempts/v7',
    }))
    expect(result.exitCode).toBe(0)
  })

  it('dispatches a registered future verb through its injected handler', async () => {
    const handler = vi.fn(async (args) => ({
      exitCode: 0,
      stdout: `verified ${args.join(',')}\n`,
      stderr: '',
    }))

    const result = await runCli([
      'verify-source-policy-contract', '--vitest-json', '/safe/vitest.json',
    ], { commandHandlers: { 'verify-source-policy-contract': handler } })

    expect(handler).toHaveBeenCalledWith(['--vitest-json', '/safe/vitest.json'])
    expect(result).toEqual({ exitCode: 0, stdout: 'verified --vitest-json,/safe/vitest.json\n', stderr: '' })
  })
})

describe('customer-defect-triage CLI', () => {
  it('runs documented Stage 2 public capture commands only at canonical attempt-v7 paths', async () => {
    const calls = []
    const runtime = { canonicalRoot: '/canonical/output/customer-defect-triage', currentCommit: () => 'a'.repeat(40),
      currentTree: () => 'b'.repeat(40), stage2Public: async (kind, options) => { calls.push([kind, options]); return { path: options.outputDir } } }
    const evaluation = await runCli(['evaluate-triage', '--fixtures', '/fixture.json', '--output-dir', '/canonical/output/customer-defect-triage/gates/stage-2/attempts/v7/automated/A4'], runtime)
    const attempt = await runCli(['verify-spawn-resume', '--fixtures', '/fixture.json', '--output-dir', '/canonical/output/customer-defect-triage/gates/stage-2/attempts/v7/automated/A5'], runtime)
    const review = await runCli(['render-triage-review', '--evaluation', '/canonical/output/customer-defect-triage/gates/stage-2/attempts/v7/automated/A4/evaluation.json', '--comment-facts', '/canonical/output/customer-defect-triage/gates/stage-2/attempts/v7/automated/A2/comment-author-facts.json', '--output-dir', '/canonical/output/customer-defect-triage/gates/stage-2/attempts/v7/eyeball/E1'], runtime)
    expect([evaluation.exitCode, attempt.exitCode, review.exitCode]).toEqual([0, 0, 0])
    expect(calls.map(([kind]) => kind)).toEqual(['evaluate', 'verify', 'render'])
    expect(calls.every(([, options]) => options.candidateCommit === 'a'.repeat(40) && options.candidateTree === 'b'.repeat(40))).toBe(true)
  })

  it('dispatches source approval review with only its declared decision inputs', async () => {
    const reviewSourceApprovals = vi.fn(async () => ({ approved: false, reportPath: '/safe/E2.md' }))

    const result = await runCli([
      'review-source-approvals',
      '--support-allowlist', 'skills/customer-defect-triage/config/support-actors.json',
      '--support-approval', '/safe/support-approval.json',
      '--case-status-decision', '/safe/case-status.json',
      '--approved-by', 'xuyin',
      '--output-dir', '/safe',
    ], { reviewSourceApprovals })

    expect(reviewSourceApprovals).toHaveBeenCalledWith({
      supportAllowlistPath: 'skills/customer-defect-triage/config/support-actors.json',
      supportApprovalPath: '/safe/support-approval.json',
      caseStatusDecisionPath: '/safe/case-status.json',
      approvedBy: 'xuyin',
      outputDir: '/safe',
    })
    expect(result.exitCode).toBe(3)
    expect(result.stdout).toContain('NEEDS_CONTEXT')
  })
})

describe('customer-defect-triage CLI', () => {
  it('runs approval verification as a fail-closed A5 command', async () => {
    const verifySourceApprovals = vi.fn(async () => ({ approved: true, reportPath: '/safe/A5.txt' }))
    const result = await runCli([
      'verify-source-approvals', '--support-allowlist', '/safe/allowlist.json',
      '--support-approval', '/safe/approval.json', '--case-status-decision', '/safe/case.json',
      '--output-dir', '/safe',
    ], { verifySourceApprovals })

    expect(verifySourceApprovals).toHaveBeenCalledWith({
      supportAllowlistPath: '/safe/allowlist.json', supportApprovalPath: '/safe/approval.json',
      caseStatusDecisionPath: '/safe/case.json', outputDir: '/safe',
    })
    expect(result).toEqual({ exitCode: 0, stdout: 'A5: /safe/A5.txt\n', stderr: '' })
  })

  it('dispatches A1 Vitest contract verification with artifact paths', async () => {
    const verifySourcePolicyContract = vi.fn(async () => ({ reportPath: '/safe/A1.txt' }))
    const result = await runCli([
      'verify-source-policy-contract', '--vitest-json', '/safe/vitest.json', '--output-dir', '/safe',
    ], { verifySourcePolicyContract })
    expect(verifySourcePolicyContract).toHaveBeenCalledWith({ vitestJsonPath: '/safe/vitest.json', outputDir: '/safe' })
    expect(result).toEqual({ exitCode: 0, stdout: 'A1: /safe/A1.txt\n', stderr: '' })
  })
})

describe('customer-defect-triage CLI', () => {
  it('ingests a synthetic Jira fixture through the sanitizing store boundary', () => {
    const outputDir = mkdtempSync(resolve(tmpdir(), 'customer-defect-source-'))

    const result = runSkill(['ingest', '--fixture', FIXTURE, '--output-dir', outputDir])

    expect(result.status).toBe(0)
    expect(result.stdout).toContain('Ingested 1 customer defect')
    const persisted = readFileSync(resolve(outputDir, 'BCDA-10880.json'), 'utf8')
    const record = JSON.parse(persisted)
    expect(record).toMatchObject({
      schemaVersion: 'customer-defect-triage/source-record/v2',
      sourcePolicyVersion: 'customer-defect-source-v2',
      redactionProfileVersion: 'customer-defect-redaction-v2',
    })
    expect(record.checksum).toMatch(/^[a-f0-9]{64}$/)
    expect(record.fields).not.toHaveProperty('descriptionText')
    expect(persisted).not.toContain('synthetic-password')
  })
})

describe('customer-defect-triage CLI', () => {
  it('documents Stage 6 operator commands and leaves serve unimplemented until the UI lane', async () => {
    const help = await runCli(['help'])
    const serve = await runCli(['serve'])
    const replay = await runCli(['replay-assignment-commands'])
    const notify = await runCli(['replay-notifications'])

    expect(help.exitCode).toBe(0)
    expect(help.stdout).toContain('review-operator-directory')
    expect(help.stdout).toContain('verify-operator-directory')
    expect(serve).toEqual({
      exitCode: 3, stdout: '', stderr: "Stage 6 command 'serve' is not implemented\n",
    })
    expect(replay.exitCode).toBe(1)
    expect(replay.stderr).toContain('replay-assignment-commands requires')
    expect(notify.exitCode).toBe(1)
    expect(notify.stderr).toContain('replay-notifications requires')
  })

  it('dispatches operator review and verify usage errors', async () => {
    const review = await runCli(['review-operator-directory'])
    const verify = await runCli(['verify-operator-directory'])

    expect(review.exitCode).toBe(1)
    expect(review.stderr).toContain('review-operator-directory requires --directory')
    expect(verify.exitCode).toBe(1)
    expect(verify.stderr).toContain('verify-operator-directory requires --directory')
  })
})

