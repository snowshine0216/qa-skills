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
const HEAD = spawnSync('git', ['rev-parse', 'HEAD'], {
  encoding: 'utf8', cwd: REPO_ROOT, timeout: 10_000,
}).stdout.trim()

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

  it('validates a green gate from QA_SKILLS_HOME', () => {
    const home = mkdtempSync(resolve(tmpdir(), 'customer-defect-gate-'))
    const gateDir = resolve(home, 'output/customer-defect-triage/gates/stage-1')
    mkdirSync(gateDir, { recursive: true })
    writeFileSync(resolve(gateDir, 'gate-result.json'), `${JSON.stringify({
      schemaVersion: 1,
      stage: 1,
      decision: 'green',
      evaluatedAt: '2026-08-03T08:00:00.000Z',
      commit: HEAD,
      automatedChecks: ['A1', 'A2', 'A3', 'A4'].map((id) => ({
        id,
        status: 'pass',
        evidence: `automated/${id}.txt`,
      })),
      eyeballChecks: [{ id: 'E1', status: 'approved', evidence: 'eyeball/E1.md' }],
      approvedBy: 'reviewer-account',
    })}\n`)
    for (const id of ['A1', 'A2', 'A3', 'A4']) {
      const evidenceDir = resolve(gateDir, 'automated')
      mkdirSync(evidenceDir, { recursive: true })
      writeFileSync(resolve(evidenceDir, `${id}.txt`), `commit: ${HEAD}\n`)
    }
    const eyeballDir = resolve(gateDir, 'eyeball')
    mkdirSync(eyeballDir, { recursive: true })
    writeFileSync(resolve(eyeballDir, 'E1.md'), `commit: ${HEAD}\n`)

    const result = runSkill(['require-gate', '--stage', '1'], { QA_SKILLS_HOME: home })

    expect(result.status).toBe(0)
    expect(result.stdout).toContain('Stage 1 gate: green')
  })

  it('blocks when the requested gate file is missing', () => {
    const home = mkdtempSync(resolve(tmpdir(), 'customer-defect-gate-'))

    const result = runSkill(['require-gate', '--stage', '1'], { QA_SKILLS_HOME: home })

    expect(result.status).toBe(3)
    expect(result.stderr).toContain('Stage 1 gate result is missing')
  })

  it('blocks a structurally valid gate whose commit is not current HEAD', () => {
    const home = mkdtempSync(resolve(tmpdir(), 'customer-defect-stale-gate-'))
    const gateDir = resolve(home, 'output/customer-defect-triage/gates/stage-1')
    mkdirSync(gateDir, { recursive: true })
    writeFileSync(resolve(gateDir, 'gate-result.json'), `${JSON.stringify({
      schemaVersion: 1,
      stage: 1,
      decision: 'green',
      commit: '0123456789abcdef0123456789abcdef01234567',
      automatedChecks: ['A1', 'A2', 'A3', 'A4'].map((id) => ({ id, status: 'pass' })),
      eyeballChecks: [{ id: 'E1', status: 'approved' }],
      approvedBy: 'reviewer-account',
    })}\n`)

    const result = runSkill(['require-gate', '--stage', '1'], { QA_SKILLS_HOME: home })

    expect(result.status).toBe(3)
    expect(result.stderr).toContain('does not name current HEAD')
  })

  it('runs from the repository qa-skills dispatcher', () => {
    const home = mkdtempSync(resolve(tmpdir(), 'customer-defect-dispatch-'))

    const result = runThroughQaSkills({ QA_SKILLS_HOME: home })

    expect(result.status).toBe(0)
    expect(result.stdout).toContain('Running skill: customer-defect-triage')
    expect(result.stdout).toContain('Usage: customer-defect-triage')
  })

  it('parses the explicit evidence and approver for gate writing', async () => {
    const writeGate = vi.fn(async () => ({ path: '/safe/gate-result.json' }))

    const result = await runCli([
      'write-gate', '--stage', '1', '--automated', 'A1,A2,A3,A4',
      '--eyeball', 'E1', '--decision', 'green', '--approved-by', 'xuyin',
    ], { home: () => '/safe', writeGate })

    expect(writeGate).toHaveBeenCalledWith({
      stage: 1,
      automatedIds: ['A1', 'A2', 'A3', 'A4'],
      eyeballIds: ['E1'],
      decision: 'green',
      approvedBy: 'xuyin',
      outputDir: '/safe/output/customer-defect-triage/gates/stage-1',
    })
    expect(result.exitCode).toBe(0)
    expect(result.stdout).toContain('Stage 1 gate written')
  })

  it('ingests a synthetic Jira fixture through the sanitizing store boundary', () => {
    const outputDir = mkdtempSync(resolve(tmpdir(), 'customer-defect-source-'))

    const result = runSkill(['ingest', '--fixture', FIXTURE, '--output-dir', outputDir])

    expect(result.status).toBe(0)
    expect(result.stdout).toContain('Ingested 1 customer defect')
    const persisted = readFileSync(resolve(outputDir, 'BCDA-10880.json'), 'utf8')
    expect(JSON.parse(persisted).schemaVersion).toBe(1)
    expect(persisted).toContain('password: [REDACTED]')
    expect(persisted).not.toContain('synthetic-password')
  })
})
