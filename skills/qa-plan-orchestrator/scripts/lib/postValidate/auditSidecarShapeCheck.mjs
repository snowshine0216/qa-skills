// Coverage-preservation audit sidecar loading + schema-shape check, shared by
// postValidatePhase5a/5b/6, extracted out of runPhase.mjs (batch-8, postValidate
// domain seam).
import { readFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { fileExists } from '../../../../../lib/json-io.mjs'
import { validateAuditSidecar } from '../coveragePreservation/coveragePreservationAudit.mjs'

// Coverage-preservation audit sidecar (spec §4, CONTEXT.md term): the
// per-round JSON qa-refactor (phase5a/5b) or the phase6 draft agent emits
// when a round removes scenarios
// (`{round, removed: [{removed_title, disposition, target_title, reason}]}`).
// Absent file -> {} (back-compat with runs that predate Task 3.1/3.3, and
// with rounds that removed nothing). Unparseable file -> {} rather than a
// thrown SyntaxError: auditedRemovals({}) resolves to an empty audited set,
// so any real removal still surfaces as a "silent coverage regression"
// validation failure instead of crashing post-validation.
//
// Filename is phase-qualified (coverage_preservation_audit_<phaseId>_r<N>.json),
// deliberately DIVERGING from the bare coverage_preservation_audit_r<N>.json
// pinned in spec/CONTEXT.md: round counters are per-phase (task[phaseId +
// '_round'], workflowState.mjs getNextPhaseRound), so a single run dir can
// hold a round-1 draft for phase5a AND phase6 (and phase5b) at once — the
// bare filename would let a later phase's round-N write silently clobber an
// earlier phase's round-N sidecar. See Task 3.3 report for the writeup.
export async function loadAuditSidecar(runDir, phaseId, round, outputFiles = []) {
  const repairPath = outputFiles.find((path) => basename(path).startsWith('coverage_preservation_audit_'))
  const sidecarPath = repairPath || join(runDir, `coverage_preservation_audit_${phaseId}_r${round}.json`)
  if (!(await fileExists(sidecarPath))) return {}
  try {
    return JSON.parse(await readFile(sidecarPath, 'utf8'))
  } catch (err) {
    console.warn(`[${phaseId}] coverage-preservation audit sidecar at ${sidecarPath} is not valid JSON (${err.message}); treating as absent.`)
    return {}
  }
}

// Pure: build zero or one runValidations check entry that schema-validates
// the round's audit sidecar via validateAuditSidecar (Task 3.1). Task 3.2
// only wired auditedRemovals() into the preservation validators — that
// helper accepts any row with a truthy removed_title, so a malformed
// disposition/reason/target_title silently suppressed a real regression
// (Task 3.3 mandated obligation #2). Skips the check when the sidecar is
// absent ({} from loadAuditSidecar) so runs with no removals stay silent.
export function buildAuditSidecarShapeCheck(label, sidecar, advisoryContext) {
  if (!sidecar || Object.keys(sidecar).length === 0) return []
  return [{ label, result: validateAuditSidecar(sidecar), advisoryContext }]
}
