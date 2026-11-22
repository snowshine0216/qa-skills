// The interactive fix spawn manifest (`run.sh fix`, SPEC-actions F5 as amended 2026-11-21), pure: one
// automation-review-fix request whose task is the filled fix prompt and whose output is the case's own fix plan.
import { describe, expect, it } from 'vitest'
import { dispatchOf } from '../../../../../lib/dispatchEnvelope.mjs'
import { FIX_AGENT, buildFixManifest, fixManifestPath, fixResumeLine } from '../../lib/fix/manifest.mjs'

const RUN_DIR = '/data/output/automation-review/afternoon/2026-11-19'
const CASE_ID = 'afternoon:2026-11-19:wdio-jenkins:LibraryHome:TC76714'
const SLUG = 'afternoon_2026-11-19_wdio-jenkins_LibraryHome_TC76714'
const FIX_DIR = `${RUN_DIR}/handoff/fix/${SLUG}`

describe('fixManifestPath', () => {
  it('is manifest.json in the case\'s fix folder', () => {
    expect(fixManifestPath(FIX_DIR)).toBe(`${FIX_DIR}/manifest.json`)
  })
})

describe('fixResumeLine', () => {
  it('is the run.sh fix-resume line for the run folder and the case, quoted when needed', () => {
    expect(fixResumeLine(RUN_DIR, CASE_ID)).toBe(`bash skills/automation-review/scripts/run.sh fix-resume --run ${RUN_DIR} --case ${CASE_ID}`)
    expect(fixResumeLine('/tmp/my runs/x', CASE_ID)).toBe(`bash skills/automation-review/scripts/run.sh fix-resume --run '/tmp/my runs/x' --case ${CASE_ID}`)
  })
})

describe('buildFixManifest', () => {
  const manifest = buildFixManifest({ runId: 'afternoon:2026-11-19', runDir: RUN_DIR, caseId: CASE_ID, fixDir: FIX_DIR, slug: SLUG, task: 'the fix prompt' })

  it('has the manifest conventions: apiVersion, kind, stage, run, case and the resume line', () => {
    expect(manifest).toMatchObject({
      apiVersion: 'automation-review/v1', kind: 'FixManifest', stage: 'fix', runId: 'afternoon:2026-11-19', runDir: RUN_DIR, caseId: CASE_ID,
      resume: fixResumeLine(RUN_DIR, CASE_ID),
    })
    expect(Object.isFrozen(manifest)).toBe(true)
  })

  it('holds ONE automation-review-fix request: label fix:<slug>, the prompt verbatim, the fix plan as output', () => {
    expect(manifest.requests).toHaveLength(1)
    const [request] = manifest.requests
    expect(FIX_AGENT).toBe('automation-review-fix')
    expect(dispatchOf(request)).toEqual({
      agentName: 'automation-review-fix',
      args: { label: `fix:${SLUG}`, task: 'the fix prompt', output_file: `${FIX_DIR}/work/fix_plan.json` },
    })
    expect(request).toMatchObject({ caseId: CASE_ID, output: `${FIX_DIR}/work/fix_plan.json` })
    expect(request).not.toHaveProperty('dispatch.model')
  })
})
