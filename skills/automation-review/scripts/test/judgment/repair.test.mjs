import { describe, it, expect } from 'vitest'
import { buildJudgeManifest } from '../../lib/judgment/manifest.mjs'
import { REPAIR_MANIFEST_FILE, buildRepairManifest, failingRequests, previousPath, slugOf } from '../../lib/judgment/repair.mjs'

const RUN_DIR = '/data/output/automation-review/reporteditor/2026-11-18'
const MANIFEST = buildJudgeManifest({ runId: 'reporteditor:2026-11-18', runDir: RUN_DIR, clusters: [
  { id: 'A_WDIO#1:none:aaaa1111', slug: 'A_WDIO_1_none_aaaa1111', cases: 2, images: 0 },
  { id: 'B_WDIO#2:none:bbbb2222', slug: 'B_WDIO_2_none_bbbb2222', cases: 1, images: 3 },
] })
const [A, B] = MANIFEST.requests

describe('repair paths', () => {
  it('the slug comes from the output file; the previous output is kept under judgment/repair/', () => {
    expect(slugOf(A)).toBe('A_WDIO_1_none_aaaa1111')
    expect(previousPath(A)).toBe('judgment/repair/A_WDIO_1_none_aaaa1111.previous.json')
    expect(REPAIR_MANIFEST_FILE).toBe('judgment/repair/manifest.json')
  })
})

describe('failingRequests', () => {
  it('keeps requests whose output is missing or invalid, in manifest order', () => {
    const checked = [
      { request: A, output: null, validation: { ok: false, errors: ['output: missing (judgment/out/A_WDIO_1_none_aaaa1111.json)'] } },
      { request: B, output: {}, validation: { ok: true, errors: [] } },
    ]
    expect(failingRequests(checked).map((c) => c.request.cluster)).toEqual([A.cluster])
  })
})

describe('buildRepairManifest', () => {
  const failures = [
    { request: A, errors: ['output: missing (judgment/out/A_WDIO_1_none_aaaa1111.json)'], previous: null },
    { request: B, errors: ['results[0] (TC2).class: must be one of POSSIBLE PROD, SCRIPT, IMAGE, ENV, NOT ASSESSED', 'results: no result for x (TC3)'], previous: previousPath(B) },
  ]
  const manifest = buildRepairManifest({ runId: 'reporteditor:2026-11-18', runDir: RUN_DIR, failures })

  it('has one request per failing group, same agent, same output file, and the resume command', () => {
    expect(manifest).toMatchObject({ apiVersion: 'automation-review/v1', kind: 'JudgeRepairManifest', stage: 'judge-repair', runId: 'reporteditor:2026-11-18', runDir: RUN_DIR,
      resume: `bash skills/automation-review/scripts/run.sh resume --run ${RUN_DIR}` })
    expect(manifest.requests.map((r) => r.cluster)).toEqual([A.cluster, B.cluster])
    expect(manifest.requests.every((r) => r.dispatch.agentName === 'automation-review-judge')).toBe(true)
    expect(manifest.requests[1]).toMatchObject({ input: B.input, output: B.output, previous: previousPath(B), errors: failures[1].errors,
      dispatch: { args: { label: 'judge-repair:B_WDIO_2_none_bbbb2222', output_file: `${RUN_DIR}/${B.output}` } } })
  })

  it('the task names the original input, the previous output and the exact validation errors', () => {
    const task = manifest.requests[1].dispatch.args.task
    expect(task).toContain(`Input: ${RUN_DIR}/${B.input}`)
    expect(task).toContain(`Previous output: ${RUN_DIR}/judgment/repair/B_WDIO_2_none_bbbb2222.previous.json`)
    expect(task).toContain('- results[0] (TC2).class: must be one of POSSIBLE PROD, SCRIPT, IMAGE, ENV, NOT ASSESSED\n- results: no result for x (TC3)')
    expect(task).toContain(`Output: write the corrected result JSON to ${RUN_DIR}/${B.output}`)
    expect(task).toMatch(/one repair round/i)
  })

  it('a missing output says so', () => {
    expect(manifest.requests[0].dispatch.args.task).toContain('Previous output: none (the output file was missing)')
  })

  it('caps a very long error list and says how many were left out', () => {
    const many = Array.from({ length: 45 }, (_, i) => `results[${i}] (T${i}).class: bad`)
    const task = buildRepairManifest({ runId: 'r:2026-11-18', runDir: RUN_DIR, failures: [{ request: A, errors: many, previous: null }] }).requests[0].dispatch.args.task
    expect(task).toContain('- results[39] (T39).class: bad')
    expect(task).not.toContain('results[40]')
    expect(task).toContain('(+5 more errors)')
  })
})
