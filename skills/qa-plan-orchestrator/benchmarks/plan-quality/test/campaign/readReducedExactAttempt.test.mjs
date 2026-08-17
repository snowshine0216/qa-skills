import { createHash } from 'node:crypto'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { issueReducedExactAttempt, readReducedExactAttempt } from '../../lib/campaign/readReducedExactAttempt.mjs'

const CASE = 'BCVE-6124'
const CAMPAIGN = 'dynamic-template-v5-replay'
const SOURCE_SHA = 'a'.repeat(64)
const TEMPLATE_SHA = '7900a598e3ad481ff778be8ead61808513fa5a460f6db3741b28cf2ab1f8e3a2'
const LIVE_SKILL = 'qa-plan-orchestrator-dynamic-template-v5'
const SHARED_NAMES = [
  'feature_identity', 'input_digests', 'cutoff_isolation', 'jira_search_coverage', 'github_dispositions',
  'plan_grammar', 'golden_obligation_accounting', 'defect_key_partition', 'exact_coordinates',
  'foreign_feature_contamination', 'design_provenance',
]
const REDUCED_NAMES = [...SHARED_NAMES, 'generator_completeness', 'generator_receipts']
const PLAN = `# Plan preamble checkout flow

* <P0> Full-width — checkout
  - Use BCVE-7001 and validate NFKC Ｃｈｅｃｋｏｕｔ flow.

* <P1> Full-width — checkout
  - Product team Design Test Environment

* <P1> Regression
  - Investigate BCVE-9001.

post-scenario checkout flow
`
const goldenPath = fileURLToPath(new URL('../fixtures/campaign/evidence/golden.json', import.meta.url))
const temps = []
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')
const json = value => `${JSON.stringify(value, null, 2)}\n`
const scratch = async prefix => {
  const root = await mkdtemp(join(tmpdir(), prefix))
  temps.push(root)
  return root
}
const writeJson = async (path, value) => {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, json(value))
}
const writeBytes = async (path, bytes) => {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, bytes)
}
const identityFor = () => ({ campaign: CAMPAIGN, case_id: CASE, lane: 'unified', trial: 1, attempt: 1 })
const configFor = () => ({
  id: CAMPAIGN,
  cases: [CASE, 'BCFR-4963'],
  modelPolicy: { generator: 'dynamic-template-v5' },
  exactSources: { [CASE]: { golden_path: goldenPath } },
})

const writeGenerator = async (generatorDir, { experiment = true, sourceSha = SOURCE_SHA, plan = PLAN } = {}) => {
  await mkdir(generatorDir, { recursive: true })
  await writeFile(join(generatorDir, 'qa_plan_final.md'), plan)
  await writeJson(join(generatorDir, 'run.json'), experiment
    ? { experiment: { source_snapshot_sha256: sourceSha, template_sha256: TEMPLATE_SHA, subagent_calls_used: 1 } }
    : {})
  await writeJson(join(generatorDir, 'task.json'), { dynamic_state: { calls: [{ action: 'draft' }], validation: { blocking_gaps: [] } } })
  await writeJson(join(generatorDir, 'source_snapshot.json'), { sha256: sourceSha })
  await writeJson(join(generatorDir, 'run_report.json'), { experiment: { source_snapshot_sha256: sourceSha } })
  await writeFile(join(generatorDir, 'trace.jsonl'), `${JSON.stringify({ kind: 'llm', lifecycle: 'completed', call_id: 'draft-1', tokens: { measurable: true }, token_source: 'exact' })}\n`)
}

const writeLockFamily = async (outputRoot) => {
  const frozen = join(outputRoot, 'frozen')
  const jiraPath = join(frozen, 'jira_catalog.json')
  const githubPath = join(frozen, 'github_eligible.json')
  const confluencePath = join(frozen, 'confluence.json')
  await writeJson(jiraPath, {
    terminal: true,
    members: [
      { key: 'BCVE-6124', type: 'Feature', created: '2026-07-01T00:00:00Z' },
      { key: 'BCVE-7001', type: 'Story', created: '2026-07-02T00:00:00Z' },
      { key: 'BCVE-9001', type: 'Defect', created: '2026-08-02T00:00:00Z' },
    ],
  })
  await writeJson(githubPath, {
    search_ledger: [
      { key: 'BCVE-6124', terminal: true, status: 'complete' },
      { key: 'BCVE-7001', terminal: true, status: 'complete' },
    ],
    included_ledger: [
      { key: 'BCVE-6124', pr: 6124, fetch_status: 'complete', terminal: true },
      { key: 'BCVE-7001', pr: 7001, fetch_status: 'complete', terminal: true },
    ],
    excluded_ledger: [],
  })
  await writeJson(confluencePath, { ok: true })
  const [jiraDigest, githubDigest, confluenceDigest] = await Promise.all([
    readFile(jiraPath).then(sha256),
    readFile(githubPath).then(sha256),
    readFile(confluencePath).then(sha256),
  ])
  const lockPath = join(outputRoot, 'inputs.lock.json')
  const lock = {
    schema_version: 2,
    campaign_id: CAMPAIGN,
    frozen_root: frozen,
    cases: {
      [CASE]: {
        lanes: {
          unified: {
            as_of: '2026-07-31',
            case_id: CASE,
            lane: 'unified',
            design_evidence: 'retrospective',
            families: {
              confluence: { status: 'frozen', files: [{ path: confluencePath, sha256: confluenceDigest }] },
              figma: { status: 'not_applicable', files: [] },
              jira: {
                status: 'frozen',
                files: [{
                  path: jiraPath, sha256: jiraDigest, audit_only: true, generator_visible: false, target_path: 'audit/jira_catalog.json',
                }],
              },
              github: {
                status: 'frozen',
                files: [{
                  path: githubPath, sha256: githubDigest, audit_only: true, generator_visible: false, target_path: 'audit/github_eligible.json',
                }],
              },
            },
          },
        },
      },
    },
  }
  await writeJson(lockPath, lock)
  return lockPath
}

const sourceEntry = async path => ({ path, digest: sha256(await readFile(path)) })

const writeBinding = async ({ identity, attemptRoot, generatorDir, lockPath, ok = true }) => {
  const binding = {
    ok,
    identity,
    sources: {
      plan: await sourceEntry(join(generatorDir, 'qa_plan_final.md')),
      input_lock: await sourceEntry(lockPath),
      run: await sourceEntry(join(generatorDir, 'run.json')),
      task: await sourceEntry(join(generatorDir, 'task.json')),
      source_snapshot: await sourceEntry(join(generatorDir, 'source_snapshot.json')),
      run_report: await sourceEntry(join(generatorDir, 'run_report.json')),
      trace: await sourceEntry(join(generatorDir, 'trace.jsonl')),
    },
  }
  const bindingPath = join(attemptRoot, 'generator-binding.json')
  await writeBytes(bindingPath, json(binding))
  return bindingPath
}

const writeReducedFixture = async ({ experiment = true, bindingOk = true } = {}) => {
  const outputRoot = await scratch('qpo-v5-s4-reduced-')
  const identity = identityFor()
  const config = configFor()
  const attemptRoot = join(outputRoot, 'trials', CASE, 'unified', 'trial-1', 'attempt-1')
  const generatorDir = join(attemptRoot, 'generator')
  await writeJson(join(outputRoot, CASE, 'source-run.receipt.json'), { sha256: SOURCE_SHA })
  const lockPath = await writeLockFamily(outputRoot)
  await writeGenerator(generatorDir, { experiment })
  const bindingPath = await writeBinding({ identity, attemptRoot, generatorDir, lockPath, ok: bindingOk })
  return { outputRoot, identity, config, attemptRoot, generatorDir, lockPath, bindingPath }
}

afterEach(() => Promise.all(temps.splice(0).map(root => rm(root, { recursive: true, force: true }))))

describe('readReducedExactAttempt', () => {
  it('emits the reduced exact names and issues evaluations/.../exact.json', async () => {
    const fixture = await writeReducedFixture()
    const issued = await issueReducedExactAttempt({
      outputRoot: fixture.outputRoot, repoRoot: fixture.outputRoot, config: fixture.config, identity: fixture.identity,
    })
    const exactPath = join(fixture.outputRoot, 'evaluations', CASE, 'unified', 'trial-1', 'attempt-1', 'exact.json')
    const exact = JSON.parse(await readFile(exactPath, 'utf8'))
    expect(issued.issued_receipt.path).toBe(exactPath)
    expect(exact.checks.map(check => check.name)).toEqual(REDUCED_NAMES)
    expect(SHARED_NAMES.every(name => exact.checks.some(check => check.name === name))).toBe(true)
    expect(exact.checks.some(check => check.name === 'phase_completeness' || check.name === 'model_receipts')).toBe(false)
    expect(exact.checks.find(check => check.name === 'generator_completeness')?.status).toBe('valid')
    expect(exact.checks.find(check => check.name === 'generator_receipts')?.status).toBe('valid')
  })

  it('re-runs verifyRun and fails generator_completeness even when binding.ok is true', async () => {
    const fixture = await writeReducedFixture()
    await writeJson(join(fixture.generatorDir, 'run.json'), {})
    const binding = JSON.parse(await readFile(fixture.bindingPath, 'utf8'))
    binding.ok = true
    binding.sources.run.digest = sha256(await readFile(join(fixture.generatorDir, 'run.json')))
    await writeBytes(fixture.bindingPath, json(binding))
    try {
      const result = await readReducedExactAttempt({
        outputRoot: fixture.outputRoot, repoRoot: fixture.outputRoot, config: fixture.config, identity: fixture.identity,
      })
      expect(result.checks.find(check => check.name === 'generator_completeness')?.status).toBe('invalid')
    } catch (error) {
      expect(error.message).toMatch(/^EXACT_ATTEMPT:/)
    }
  })

  it('fail-closes when a bound source digest drifts', async () => {
    const fixture = await writeReducedFixture()
    await writeJson(join(fixture.generatorDir, 'source_snapshot.json'), { sha256: 'b'.repeat(64) })
    await expect(readReducedExactAttempt({
      outputRoot: fixture.outputRoot, repoRoot: fixture.outputRoot, config: fixture.config, identity: fixture.identity,
    })).rejects.toThrow(/^EXACT_ATTEMPT:/)
  })

  it('fail-closes when generator-binding.json is missing', async () => {
    const fixture = await writeReducedFixture()
    await rm(fixture.bindingPath)
    await expect(readReducedExactAttempt({
      outputRoot: fixture.outputRoot, repoRoot: fixture.outputRoot, config: fixture.config, identity: fixture.identity,
    })).rejects.toThrow(/^EXACT_ATTEMPT:/)
  })

  it('does not accept a Current QPO-shaped attempt that only has qpo-binding.json', async () => {
    const fixture = await writeReducedFixture()
    await rm(fixture.bindingPath)
    await writeJson(join(fixture.attemptRoot, 'qpo-binding.json'), { ok: true, identity: fixture.identity, sources: {} })
    await expect(readReducedExactAttempt({
      outputRoot: fixture.outputRoot, repoRoot: fixture.outputRoot, config: fixture.config, identity: fixture.identity,
    })).rejects.toThrow(/^EXACT_ATTEMPT:/)
  })

  it('refuses a live Dynamic-template-v5 run path in the binding', async () => {
    const fixture = await writeReducedFixture()
    const binding = JSON.parse(await readFile(fixture.bindingPath, 'utf8'))
    binding.sources.plan.path = `/tmp/${LIVE_SKILL}/${CASE}/qa_plan_final.md`
    await writeBytes(fixture.bindingPath, json(binding))
    await expect(readReducedExactAttempt({
      outputRoot: fixture.outputRoot, repoRoot: fixture.outputRoot, config: fixture.config, identity: fixture.identity,
    })).rejects.toThrow(/^EXACT_ATTEMPT:/)
  })
})
