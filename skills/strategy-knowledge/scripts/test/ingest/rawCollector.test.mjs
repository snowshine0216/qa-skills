// Unit tests for rawCollector.mjs
// TDD: written before implementation.

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  existsSync,
  readdirSync,
  rmSync,
  readFileSync,
} from 'node:fs'
import { basename, join } from 'node:path'
import { validateFeedbackEvidence } from '../../lib/ingest/feedbackEvidenceValidator.mjs'
import { tmpdir } from 'node:os'
import { collect } from '../../lib/ingest/rawCollector.mjs'
import { humanRootCause } from '../../../../customer-defect-triage/scripts/test/knowledge/readinessFixtures.mjs'

describe('rawCollector.collect', () => {
  let tmpRoot
  let outputDir
  let rawDir

  beforeEach(() => {
    tmpRoot = mkdtempSync(join(tmpdir(), 'raw-collector-test-'))
    outputDir = join(tmpRoot, 'output')
    rawDir = join(tmpRoot, 'raw')
    mkdirSync(outputDir, { recursive: true })
  })

  afterEach(() => {
    rmSync(tmpRoot, { recursive: true, force: true })
  })

  function createSourceRun(source, runKey, files) {
    const runDir = join(outputDir, source, runKey)
    mkdirSync(runDir, { recursive: true })
    for (const [name, content] of Object.entries(files)) {
      writeFileSync(join(runDir, name), content)
    }
    return runDir
  }

  it('copies files to knowledge/raw/<source>/<key>/', async () => {
    createSourceRun('qa-browser-test', 'BCIN-2681', {
      'lessons_learned.md': '# Lessons\nSome content here',
      'test_progress.md': '# Progress\nAll done',
    })

    const result = await collect(outputDir, 'qa-browser-test', 'BCIN-2681', rawDir)

    expect(result.collected).toHaveLength(2)
    const destDir = join(rawDir, 'qa-browser-test', 'BCIN-2681')
    expect(existsSync(join(destDir, 'lessons_learned.md'))).toBe(true)
    expect(existsSync(join(destDir, 'test_progress.md'))).toBe(true)
  })

  it('file contents are preserved after copy', async () => {
    const content = '# Test Lessons\nSelector: div.mstr-modal\nPattern: catch 401, retry'
    createSourceRun('qa-browser-test', 'BCIN-2681', { 'lessons_learned.md': content })

    await collect(outputDir, 'qa-browser-test', 'BCIN-2681', rawDir)

    const copied = readFileSync(join(rawDir, 'qa-browser-test', 'BCIN-2681', 'lessons_learned.md'), 'utf-8')
    expect(copied).toBe(content)
  })

  it('creates subdirectories on demand', async () => {
    createSourceRun('qa-plan-orchestrator', 'BCED-4945', {
      'qa_plan_final.md': '# QA Plan\nFinal plan',
    })

    expect(existsSync(join(rawDir, 'qa-plan-orchestrator'))).toBe(false)

    await collect(outputDir, 'qa-plan-orchestrator', 'BCED-4945', rawDir)

    expect(existsSync(join(rawDir, 'qa-plan-orchestrator', 'BCED-4945'))).toBe(true)
  })

  it('returns warning (non-fatal) when source output dir is missing', async () => {
    // No source dir created at all
    const result = await collect(outputDir, 'qa-browser-test', 'BCIN-9999', rawDir)

    expect(result.collected).toEqual([])
    expect(result.warnings).toHaveLength(1)
    expect(result.warnings[0]).toContain('qa-browser-test')
    expect(result.warnings[0]).toContain('BCIN-9999')
  })

  it('returns warning (non-fatal) when source run dir exists but has no matching files', async () => {
    const runDir = join(outputDir, 'qa-browser-test', 'BCIN-2681')
    mkdirSync(runDir, { recursive: true })
    writeFileSync(join(runDir, 'state.json'), '{}')  // JSON not MD

    const result = await collect(outputDir, 'qa-browser-test', 'BCIN-2681', rawDir)

    expect(result.collected).toEqual([])
    expect(result.warnings).toHaveLength(1)
    expect(result.warnings[0]).toContain('No output files found')
  })

  it('rejects invalid source (not in allowlist)', async () => {
    await expect(
      collect(outputDir, 'unknown-skill', 'BCIN-2681', rawDir)
    ).rejects.toThrow(/Invalid source/)
  })

  it('rejects runKey that does not match Jira key pattern', async () => {
    await expect(
      collect(outputDir, 'qa-browser-test', 'not-a-jira-key', rawDir)
    ).rejects.toThrow(/Invalid run key/)
  })

  it('accepts all three valid source skills', async () => {
    for (const source of ['qa-plan-orchestrator', 'qa-browser-test', 'defects-analysis']) {
      createSourceRun(source, 'BCIN-0001', { 'test.md': '# content' })
      const result = await collect(outputDir, source, 'BCIN-0001', rawDir)
      expect(result.collected.length).toBeGreaterThan(0)
    }
  })

  it('accepts various Jira key formats', async () => {
    const validKeys = ['BCIN-2681', 'BCED-4945', 'QA-123', 'PROJ-99999']
    for (const key of validKeys) {
      createSourceRun('qa-browser-test', key, { 'lessons.md': '# test' })
      const result = await collect(outputDir, 'qa-browser-test', key, rawDir)
      expect(result.collected.length).toBeGreaterThan(0)
    }
  })

  it('collects markdown files in context/ subdirectory', async () => {
    const runDir = join(outputDir, 'qa-plan-orchestrator', 'BCED-4945')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'qa_plan_final.md'), '# QA Plan')
    writeFileSync(join(runDir, 'context', 'domain_context.md'), '# Domain context')

    const result = await collect(outputDir, 'qa-plan-orchestrator', 'BCED-4945', rawDir)

    // Should collect top-level and context/ .md files
    expect(result.collected.length).toBeGreaterThanOrEqual(1)
    const destDir = join(rawDir, 'qa-plan-orchestrator', 'BCED-4945')
    expect(existsSync(join(destDir, 'qa_plan_final.md'))).toBe(true)
  })

  it('returns collected file paths in result', async () => {
    createSourceRun('defects-analysis', 'BCIN-100', {
      'BCIN-100_REPORT_FINAL.md': '# Report',
    })

    const result = await collect(outputDir, 'defects-analysis', 'BCIN-100', rawDir)

    expect(result.collected).toHaveLength(1)
    expect(result.collected[0]).toContain('BCIN-100_REPORT_FINAL.md')
  })

  // Task 8 Step 5 (verbatim from the brief): the browser feedback sidecar is the
  // ONLY JSON the collector may take, and it is validated before collection.
  it('collects the exact browser feedback sidecar but ignores unrelated JSON', async () => {
    createSourceRun('qa-browser-test', 'BCIN-8337', {
      'knowledge_feedback_results.json': '{"probes":[]}',
      'task.json': '{"ignored":true}',
    })

    const result = await collect(outputDir, 'qa-browser-test', 'BCIN-8337', rawDir)
    expect(result.collected.map((path) => basename(path))).toEqual(['knowledge_feedback_results.json'])
  })

  it('rejects feedback containing secrets or unrestricted runtime payloads', () => {
    const result = validateFeedbackEvidence({
      probes: [{ probe_id: 'probe_1', result_ref: '/absolute/path', raw_error: 'Bearer secret' }],
    })
    expect(result.ok).toBe(false)
    expect(result.errors).toEqual(expect.arrayContaining([
      expect.stringMatching(/relative result_ref/i),
      expect.stringMatching(/forbidden field|secret/i),
    ]))
  })

  it('refuses to collect a feedback sidecar that fails validation', async () => {
    createSourceRun('qa-browser-test', 'BCIN-8338', {
      'knowledge_feedback_results.json': JSON.stringify({
        probes: [{ probe_id: 'probe_1', result_ref: '/absolute/path', raw_error: 'Bearer secret' }],
      }),
    })

    const result = await collect(outputDir, 'qa-browser-test', 'BCIN-8338', rawDir)
    expect(result.collected).toEqual([])
    expect(result.warnings.some((w) => /feedback|validation/i.test(w))).toBe(true)
    expect(existsSync(join(rawDir, 'qa-browser-test', 'BCIN-8338', 'knowledge_feedback_results.json'))).toBe(false)
  })

  it('still collects context markdown alongside the feedback sidecar', async () => {
    const runDir = join(outputDir, 'qa-browser-test', 'BCIN-8339')
    mkdirSync(join(runDir, 'context'), { recursive: true })
    writeFileSync(join(runDir, 'lessons_learned.md'), '# Lessons')
    writeFileSync(join(runDir, 'context', 'domain.md'), '# Domain')
    writeFileSync(join(runDir, 'knowledge_feedback_results.json'), '{"records":[]}')

    const result = await collect(outputDir, 'qa-browser-test', 'BCIN-8339', rawDir)
    const names = result.collected.map((path) => basename(path)).sort()
    expect(names).toEqual(['domain.md', 'knowledge_feedback_results.json', 'lessons_learned.md'])
  })

  it('is idempotent: re-collecting overwrites but does not duplicate', async () => {
    createSourceRun('qa-browser-test', 'BCIN-2681', {
      'lessons_learned.md': 'original',
    })

    await collect(outputDir, 'qa-browser-test', 'BCIN-2681', rawDir)

    // Update the source file
    writeFileSync(join(outputDir, 'qa-browser-test', 'BCIN-2681', 'lessons_learned.md'), 'updated')
    await collect(outputDir, 'qa-browser-test', 'BCIN-2681', rawDir)

    const files = readdirSync(join(rawDir, 'qa-browser-test', 'BCIN-2681'))
    expect(files).toHaveLength(1)
    const content = readFileSync(join(rawDir, 'qa-browser-test', 'BCIN-2681', 'lessons_learned.md'), 'utf-8')
    expect(content).toBe('updated')
  })

  it('accepts customer-defect-triage and collects a valid closed record plus paired markdown', async () => {
    const record = humanRootCause()
    createSourceRun('customer-defect-triage', 'BCDA-10880', {
      'closed_defect_record.json': JSON.stringify(record),
      'closed-defect.md': `# ${record.issueKey}\n`,
    })

    const result = await collect(outputDir, 'customer-defect-triage', 'BCDA-10880', rawDir)
    const destDir = join(rawDir, 'customer-defect-triage', 'BCDA-10880', record.closureRevision)
    expect(result.collected.map((path) => basename(path)).sort()).toEqual([
      'closed-defect.md',
      'closed_defect_record.json',
    ])
    expect(existsSync(join(destDir, 'closed_defect_record.json'))).toBe(true)
    expect(existsSync(join(destDir, 'closed-defect.md'))).toBe(true)
  })

  it('refuses an invalid or secret-bearing closed record and does not copy the paired markdown', async () => {
    createSourceRun('customer-defect-triage', 'BCDA-10881', {
      'closed_defect_record.json': JSON.stringify({
        ...humanRootCause(),
        lessons: {
          ...humanRootCause().lessons,
          rootCause: [{
            evidenceId: 'comment-1',
            excerpt: 'password: CustomerPass123',
            authorKind: 'human',
          }],
        },
      }),
      'closed-defect.md': '# must not copy\n',
    })

    const result = await collect(outputDir, 'customer-defect-triage', 'BCDA-10881', rawDir)
    const destDir = join(rawDir, 'customer-defect-triage', 'BCDA-10881')
    expect(result.collected).toEqual([])
    expect(result.warnings.some((warning) => /closed.defect|validation|refused/i.test(warning))).toBe(true)
    expect(existsSync(join(destDir, 'closed_defect_record.json'))).toBe(false)
    expect(existsSync(join(destDir, 'closed-defect.md'))).toBe(false)
  })

  it('collects two closures of the same issue into distinct raw destinations', async () => {
    const first = humanRootCause()
    const second = { ...humanRootCause(), closureRevision: 'd'.repeat(64) }
    createSourceRun('customer-defect-triage', first.issueKey, {
      'closed_defect_record.json': JSON.stringify(first),
      'closed-defect.md': '# first\n',
    })
    await collect(outputDir, 'customer-defect-triage', first.issueKey, rawDir)
    createSourceRun('customer-defect-triage', first.issueKey, {
      'closed_defect_record.json': JSON.stringify(second),
      'closed-defect.md': '# second\n',
    })
    await collect(outputDir, 'customer-defect-triage', first.issueKey, rawDir)
    const firstDest = join(rawDir, 'customer-defect-triage', first.issueKey, first.closureRevision)
    const secondDest = join(rawDir, 'customer-defect-triage', first.issueKey, second.closureRevision)
    expect(readFileSync(join(firstDest, 'closed_defect_record.json'), 'utf-8')).toContain(first.closureRevision)
    expect(readFileSync(join(secondDest, 'closed_defect_record.json'), 'utf-8')).toContain(second.closureRevision)
    expect(readdirSync(join(rawDir, 'customer-defect-triage', first.issueKey)).sort()).toEqual([
      first.closureRevision,
      second.closureRevision,
    ].sort())
  })
})
