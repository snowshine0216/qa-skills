/**
 * Task 2.5b review fix — phase5a lens-audit demoted (advisory) findings must
 * be persisted to run.advisories, not merely console.log'd and discarded.
 *
 * postValidatePhase5a is not exported (see postValidatePhase5Accept.test.mjs:
 * "We don't call postValidatePhase5a directly (it requires full FS setup)"),
 * and it calls the module-local `runValidations` directly — same-module
 * function references can't be intercepted by mocking the module from
 * outside in ESM (no dependency injection seam exists here, and adding one
 * is out of scope for this fix). So this is a two-part harness built from
 * the contract runValidations/appendAdvisory actually expose:
 *
 *  1. A source-text pin on postValidatePhase5a's call site: the lens-audit
 *     check must supply advisoryContext (this is the exact line the
 *     reviewed finding names, ~line 1198). RED while the line lacks
 *     advisoryContext; GREEN once it's wired to mirror phase6.
 *  2. A behavioral test that pipes the REAL validateCoverageCompletenessLensAudit
 *     (over-budget + unpaired fail row -> demoted to warning, not failure)
 *     through the REAL runValidations with the exact advisoryContext shape
 *     the fix uses ({ run, phaseId: 'phase5a' }), and asserts the demoted
 *     warning lands in run.advisories. This proves the mechanism the source
 *     pin certifies is wired actually does what the finding demands once
 *     wired — "advisory" means retrievable, not deleted.
 */
import { describe, it, expect, afterEach } from 'vitest'
import { mkdtempSync, mkdirSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runValidations } from '../lib/postValidate/validationRunner.mjs'
import { validateCoverageCompletenessLensAudit } from '../lib/reviewContracts/qaPlanValidators.mjs'
import { defaultRun } from '../lib/workflowState/workflowStateDefaults.mjs'

const LIB_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'lib')
// postValidatePhase5a's physical home as of batch-8's postValidate domain
// seam: its own leaf file once extracted, runPhase.mjs (the facade
// dispatcher) beforehand — checked in that order so this pin keeps working
// across the extraction commit without needing to be touched again.
const PHASE5A_HOME = existsSync(join(LIB_DIR, 'postValidate', 'postValidatePhase5a.mjs'))
  ? join(LIB_DIR, 'postValidate', 'postValidatePhase5a.mjs')
  : join(LIB_DIR, 'runPhase.mjs')

function extractPostValidatePhase5aBody(source) {
  // Once postValidatePhase5a lives in its own leaf file (postValidate/postValidatePhase5a.mjs),
  // the whole file IS the phase5a domain — batch-8 step 16 split postValidatePhase5a
  // into itself (draft resolution + no-diff gate + finalize) plus a
  // runPhase5aValidations helper (the runValidations call, including the
  // lens-audit check line this test pins) to clear the 50-line function
  // limit, so the line is no longer inside postValidatePhase5a's own body —
  // search the full file instead of slicing between function markers.
  if (PHASE5A_HOME.endsWith('postValidatePhase5a.mjs')) return source

  const startMarker = 'async function postValidatePhase5a('
  const startIdx = source.indexOf(startMarker)
  if (startIdx === -1) throw new Error(`could not locate postValidatePhase5a in ${PHASE5A_HOME}`)
  const endMarker = '\nasync function postValidatePhase5b'
  const endIdx = source.indexOf(endMarker, startIdx)
  return endIdx === -1 ? source.slice(startIdx) : source.slice(startIdx, endIdx)
}

describe('phase5a lens-audit advisory wiring (source pin — Task 2.5b review fix)', () => {
  it('passes advisoryContext on the phase5a lens-audit check, mirroring the phase6 pattern', () => {
    const source = readFileSync(PHASE5A_HOME, 'utf8')
    const body = extractPostValidatePhase5aBody(source)
    const lensAuditLine = body.split('\n').find((line) => line.includes('phase5a coverage completeness lens audit'))
    expect(lensAuditLine, `lens-audit check line not found in postValidatePhase5a (${PHASE5A_HOME})`).toBeTruthy()
    expect(lensAuditLine).toContain('advisoryContext')
  })
})

describe('phase5a lens-audit demoted warning persists to run.advisories (mechanism)', () => {
  let runDir
  afterEach(() => {
    if (runDir) rmSync(runDir, { recursive: true, force: true })
  })

  it('an over-budget unpaired fail row is demoted to a warning and recorded under phase5a', async () => {
    runDir = mkdtempSync(join(tmpdir(), 'phase5a-lens-advisory-'))
    mkdirSync(join(runDir, 'eval'), { recursive: true })

    // PATH_PARITY is status=fail with a non-empty gap_summary but NO paired
    // BF-LENS-PATH_PARITY Blocking Finding row -- below budget this is a hard
    // failure; at/over budget (spec §3, Task 2.5b) it demotes to a warning.
    const validSection = `## Coverage Completeness Lens Audit

| lens_id | lens_name | applicable | evidence | gap_summary | status |
| --- | --- | --- | --- | --- | --- |
| SET_MEMBERSHIP | Set-membership completeness | yes | confluence.md §3.1 enumerates targets | none | pass |
| NEGATIVE_VISIBILITY | Negative visibility matrix | yes | confluence.md §3.2 lists modes | none | pass |
| INTERNAL_MODEL_PARITY | Internal-model parity | yes | confluence.md §3.3 names VirtualGroup | none | pass |
| COMPOSITION_MATRIX | Composition matrix | yes | confluence.md §3.4 enumerates member types | none | pass |
| PATH_PARITY | Path parity | yes | jira.md AC8 lists undo paths | Missing undo on duplicate path | fail |
| UNIT_VS_CONTAINER | Unit-vs-container distinction | yes | confluence.md §3.5 names both menus | none | pass |
| CROSS_BOUNDARY_REF_CLEARING | Cross-boundary reference clearing | yes | confluence.md §3.6 names layouts | none | pass |
| NEGATIVE_OF_POSITIVE | Negative variant of every positive rule | yes | confluence.md §3.7 enumerates positive rules | none | pass |
| CROSS_REF_FAMILY_ENUMERATION | Enumerate every cross-reference family on the surface | yes | confluence.md §3.8 names one family; surface admits parallel families | none | pass |
`

    const result = validateCoverageCompletenessLensAudit(validSection, { overBudget: true })
    expect(result.ok).toBe(true)
    expect(result.warnings.length).toBeGreaterThan(0)

    const run = defaultRun('test-run-key')
    expect(run.advisories).toEqual([])

    await runValidations('phase5a', runDir, [
      {
        label: 'phase5a coverage completeness lens audit',
        result,
        // Exact shape postValidatePhase5a now passes (mirrors phase6's advisoryCtx6).
        advisoryContext: { run, phaseId: 'phase5a' },
      },
    ])

    expect(run.advisories.length).toBe(1)
    expect(run.advisories[0].phaseId).toBe('phase5a')
    expect(run.advisories[0].validator).toBe('phase5a coverage completeness lens audit')
    expect(run.advisories[0].message).toContain('PATH_PARITY')
    expect(run.advisories[0].message).toContain('BF-LENS-PATH_PARITY')
  })
})
