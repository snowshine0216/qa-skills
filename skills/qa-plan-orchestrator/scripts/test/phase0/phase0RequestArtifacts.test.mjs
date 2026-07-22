// Mirrored leaf test for scripts/lib/phase0/phase0RequestArtifacts.mjs —
// the request-fulfillment model bootstrap + support-only mode gate runPhase0
// writes. Neither export has any coverage elsewhere.
import { describe, it, expect, afterEach } from 'vitest'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writePhase0RequestArtifacts, assertSupportOnlyMode } from '../../lib/phase0/phase0RequestArtifacts.mjs'

describe('assertSupportOnlyMode', () => {
  it('is a no-op when the task has no supporting issue keys', () => {
    expect(() => assertSupportOnlyMode({ supporting_issue_keys: [] })).not.toThrow()
  })

  it('is a no-op when supporting issues are declared under the correct context-only policy', () => {
    expect(() => assertSupportOnlyMode({
      supporting_issue_keys: ['BCIN-2'],
      supporting_issue_policy: 'context_only_no_defect_analysis',
      defect_analysis_mode: false,
    })).not.toThrow()
  })

  it('throws when supporting issues are declared but the policy is not context-only', () => {
    expect(() => assertSupportOnlyMode({
      supporting_issue_keys: ['BCIN-2'],
      supporting_issue_policy: 'full_defect_analysis',
    })).toThrow('support-only issue context cannot be combined with defect-analysis mode')
  })

  it('throws when supporting issues are declared with the right policy string but defect_analysis_mode is also true', () => {
    expect(() => assertSupportOnlyMode({
      supporting_issue_keys: ['BCIN-2'],
      supporting_issue_policy: 'context_only_no_defect_analysis',
      defect_analysis_mode: true,
    })).toThrow('support-only issue context cannot be combined with defect-analysis mode')
  })
})

describe('writePhase0RequestArtifacts', () => {
  let runDir
  afterEach(() => {
    if (runDir) { rmSync(runDir, { recursive: true, force: true }); runDir = undefined }
  })

  const baseTask = {
    primary_feature_id: 'BCIN-1',
    seed_confluence_url: null,
    supporting_issue_keys: [],
    supporting_issue_policy: 'none',
    deep_research_policy: 'none',
    deep_research_topics: [],
  }

  it('writes the request markdown, fulfillment JSON, and fulfillment markdown artifacts', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'phase0-request-artifacts-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    const run = {}

    await writePhase0RequestArtifacts('BCIN-1', runDir, baseTask, run)

    const requestPath = join(runDir, 'context', 'supporting_issue_request_BCIN-1.md')
    const fulfillmentJsonPath = join(runDir, 'context', 'request_fulfillment_BCIN-1.json')
    const fulfillmentMdPath = join(runDir, 'context', 'request_fulfillment_BCIN-1.md')
    expect(existsSync(requestPath)).toBe(true)
    expect(existsSync(fulfillmentJsonPath)).toBe(true)
    expect(existsSync(fulfillmentMdPath)).toBe(true)
    expect(readFileSync(requestPath, 'utf8')).toContain('# Supporting Issue Request — BCIN-1')
    expect(readFileSync(requestPath, 'utf8')).toContain('primary_feature_id: BCIN-1')
    expect(run.request_fulfillment_generated_at).toBeTruthy()
  })

  it('lists "none" for seed_confluence_url and supporting_issue_keys when unset', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'phase0-request-artifacts-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    await writePhase0RequestArtifacts('BCIN-1', runDir, baseTask, {})
    const body = readFileSync(join(runDir, 'context', 'supporting_issue_request_BCIN-1.md'), 'utf8')
    expect(body).toContain('seed_confluence_url: none')
    expect(body).toContain('supporting_issue_keys: none')
  })

  it('merges with an existing fulfillment JSON on disk rather than overwriting it from scratch', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'phase0-request-artifacts-'))
    mkdirSync(join(runDir, 'context'), { recursive: true })
    const run = {}
    // First write establishes the baseline fulfillment document.
    await writePhase0RequestArtifacts('BCIN-1', runDir, baseTask, run)
    const fulfillmentJsonPath = join(runDir, 'context', 'request_fulfillment_BCIN-1.json')
    const firstPass = JSON.parse(readFileSync(fulfillmentJsonPath, 'utf8'))

    // Second write (same task) must merge over the persisted document, not clobber it.
    await writePhase0RequestArtifacts('BCIN-1', runDir, baseTask, run)
    const secondPass = JSON.parse(readFileSync(fulfillmentJsonPath, 'utf8'))
    expect(secondPass.requirements).toEqual(firstPass.requirements)
  })
})
