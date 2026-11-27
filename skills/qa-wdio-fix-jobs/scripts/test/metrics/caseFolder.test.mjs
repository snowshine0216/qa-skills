// isCaseFolder: a run folder the --mode approved-draft --case verbs work on (automation-review's script_fix
// records cover it), which the wdio_fix_run writer must skip.
import { describe, expect, it } from 'vitest'
import { isCaseFolder } from '../../lib/metrics/caseFolder.mjs'
import { DIGEST_1, DRAFT_PLAN, RUN_DIR, T, planWith } from './fixtures.mjs'

const FIX_DIR = '/repo/output/automation-review/2026-11-26-1/handoff/fix/library-home-tc00001'
const approvedDraftPlan = {
  version: 'qa-wdio-fix-plan/v1', authorization: DRAFT_PLAN.authorization, proposals: [],
  approval: { mode: 'approved-draft', areview_run: '/repo/output/automation-review/2026-11-26-1', case_id: 'x', approved_at: T('10:00:00') },
}

describe('isCaseFolder', () => {
  it('is true for an automation-review handoff/fix/<slug>/ folder (readFixContext fixDir)', () => {
    expect(isCaseFolder({ runDir: FIX_DIR, plan: null })).toBe(true)
    expect(isCaseFolder({ runDir: `${FIX_DIR}/`, plan: null })).toBe(true)
  })

  it('is true for a plan whose approval is the approved-draft reference (planMode.mjs)', () => {
    expect(isCaseFolder({ runDir: RUN_DIR, plan: approvedDraftPlan })).toBe(true)
  })

  it('is false for a direct output/qa-wdio-fix-jobs/<folder>/ run, drafted or approved', () => {
    expect(isCaseFolder({ runDir: RUN_DIR, plan: null })).toBe(false)
    expect(isCaseFolder({ runDir: RUN_DIR, plan: DRAFT_PLAN })).toBe(false)
    expect(isCaseFolder({ runDir: RUN_DIR, plan: planWith(DIGEST_1, T('10:00:00')) })).toBe(false)
  })

  it('needs both handoff and fix right above the slug', () => {
    expect(isCaseFolder({ runDir: '/repo/output/qa-wdio-fix-jobs/fix/slug', plan: null })).toBe(false)
    expect(isCaseFolder({ runDir: '/repo/output/automation-review/run/handoff/fix', plan: null })).toBe(false)
  })
})
