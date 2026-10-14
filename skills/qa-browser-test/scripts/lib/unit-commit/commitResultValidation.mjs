// Pure admissibility rules for a unit's result.json at the commit boundary. Relocated
// verbatim from atomicUnitCommit.mjs, whose commitUnitLocked is the only caller — it
// consults these twice per commit (once on a not-yet-promoted attempt, once on canonical)
// and the two passes must never diverge.
//
// Nothing here performs I/O or throws on its own except throwIfRejected, which is the
// single effect boundary that turns a rejection value into a stable-`.code` Error.
import { isValidStatus } from '../object-provisioning/objectsManifest.mjs'
import { validateComponentRecord, deriveObjectStatus } from '../object-provisioning/componentReadiness.mjs'
import {
  OBJECT_RESULT_COMPONENTS_EMPTY,
  OBJECT_COMPONENT_STATUS_CONFLICT,
  OBJECT_RESULT_STATUS_CONFLICT,
  OBJECT_COMPONENT_EVIDENCE_INVALID,
} from '../object-provisioning/objectsErrors.mjs'
import { inspectBehavioralCandidates } from '../exploration/behavioralCandidate.mjs'

const COMPONENT_LEVEL_STATUSES = ['ready', 'failed']
const SCENARIO_STATUSES = ['pass', 'fail', 'blocked']

// Pure: whether `result` carries ANY component-aware evidence this task's validation must gate
// on — either the flat/legacy-commit shape (top-level `result.components[]`) or the matrix/page
// shape (`result.objects[]`, where an INDIVIDUAL object entry carries its own `components[]`).
// An objects[] entry with no `components` key stays legacy-valid — matrixStatusTransform
// (reconciler.mjs) still derives its status from the legacy per-object `status` field.
function hasComponentAwareEvidence(result) {
  if (Array.isArray(result?.components)) return true
  return Array.isArray(result?.objects) && result.objects.some((o) => Array.isArray(o?.components))
}

// Pure: whether a parsed result.json (canonical OR a not-yet-promoted attempt) is admissible
// for `kind`. Shared by commitUnitLocked's pre-copy attempt-promotion gate and its post-copy
// canonical read so the two passes can never diverge. A component-aware object result
// (`components` present somewhere — flat or per-object in a matrix page) may omit the
// legacy top-level `status` entirely — it is derived from the components instead
// (checkComponentAwareResult validates that evidence).
export function assessCommitResult(result, kind) {
  const hasComponents = kind === 'object' && hasComponentAwareEvidence(result)
  const exhaustedObject = result?.status === 'blocked'
    && result?.status_reason?.code === 'RETRY_EXHAUSTED'
  const behavioral = inspectBehavioralCandidates(result, {
    unitKind: kind, unitId: kind === 'scenario' ? result?.scenario_id : undefined,
  })
  const isValid = behavioral.failures.length === 0 && !!result && (
    kind === 'object'
      ? ((isValidStatus(result.status) && result.status !== 'blocked') || exhaustedObject || hasComponents)
      : SCENARIO_STATUSES.includes(result.status)
  )
  return { hasComponents, isValid, behavioralFailures: behavioral.failures }
}

// Pure: validate ONE components[] array — shared by the flat/top-level shape and a single
// matrix objects[] entry's components[]. Checked in this order: empty first (a component-aware
// result must verify at least one component), then every component's OWN verification record
// (validateComponentRecord — malformed evidence must never reach commit), then each component's
// wrapper `status` against its own `verification.status` (must agree, and must be
// 'ready'/'failed' — 'unverified' is legacy/adapter-only semantics, never a fresh creator
// result). Returns `{ ok:true, status }` (the object-level status `deriveObjectStatus` derives
// from these now-trusted components) or `{ ok:false, code, message }`. `subject` names the
// object being validated in EMPTY/CONFLICT messages — `null` for the flat/top-level shape
// (message wording unchanged from before this fix), or an object id for a matrix entry.
function checkComponentsArray(components, subject = null) {
  const named = (msg) => (subject ? `object "${subject}": ${msg}` : msg)

  if (components.length === 0) {
    return {
      ok: false,
      code: OBJECT_RESULT_COMPONENTS_EMPTY,
      message: named('components[] is present but empty — a component-aware result must verify at least one component'),
    }
  }

  const evidenceErrors = components.flatMap((c, index) => {
    const check = validateComponentRecord(c?.verification)
    return check.ok ? [] : [{ index, component_id: c?.component_id, errors: check.errors }]
  })
  if (evidenceErrors.length > 0) {
    return {
      ok: false,
      code: OBJECT_COMPONENT_EVIDENCE_INVALID,
      message: named(`invalid component verification evidence: ${JSON.stringify(evidenceErrors)}`),
    }
  }

  const conflicted = components.find((c) =>
    !COMPONENT_LEVEL_STATUSES.includes(c?.status) || c.status !== c.verification.status)
  if (conflicted) {
    return {
      ok: false,
      code: OBJECT_COMPONENT_STATUS_CONFLICT,
      message: named(`component "${conflicted?.component_id}" status "${conflicted?.status}" must equal its `
        + `verification.status "${conflicted?.verification?.status}" (and be "ready" or "failed")`),
    }
  }

  const derived = deriveObjectStatus(components.map((c) => c.verification))
  return { ok: true, status: derived.status }
}

// Checklist 2 / Task 2 (fix A4), extended for matrix pages (fix A4 review, finding 3): pure —
// decide whether a component-aware object result is admissible BEFORE any canonical write, and
// what object-level status it derives to. Never throws; returns `{ ok:true, status }` or
// `{ ok:false, code, message }` for the caller to raise as a stable-`.code` Error — same
// code-identity pattern as objectsErrors.mjs.
//
// Two result shapes, mutually exclusive:
//   - Flat (legacy single-object commit): `result.components[]` at the top level. Validated via
//     checkComponentsArray, then the top-level `status` (if present) is checked against the
//     derived status — a mismatch is OBJECT_RESULT_STATUS_CONFLICT.
//   - Matrix (sub-object-v1 page): `result.objects[]`, where an individual entry MAY carry its
//     own `components[]`. Each such entry is validated the same way (checkComponentsArray,
//     "object "<id>"" naming it in EMPTY/CONFLICT messages), then that object's OWN `status` (if
//     present) is checked against ITS derived status. Objects with no `components` key are
//     skipped entirely (legacy-valid — Task 4's matrixStatusTransform still derives their status
//     from the legacy per-object `status` field). The page's own top-level `status` is passed
//     through unchanged on success — commitUnitLocked's objectStatus for a page commit has
//     always been the page-level status, never derived from one object's components.
export function checkComponentAwareResult(result) {
  if (Array.isArray(result.components)) {
    const check = checkComponentsArray(result.components)
    if (!check.ok) return check
    if (result.status !== undefined && result.status !== check.status) {
      return {
        ok: false,
        code: OBJECT_RESULT_STATUS_CONFLICT,
        message: `result.status "${result.status}" conflicts with the status derived from `
          + `components[] ("${check.status}")`,
      }
    }
    return check
  }

  const objects = Array.isArray(result.objects) ? result.objects : []
  for (const obj of objects) {
    if (!Array.isArray(obj?.components)) continue
    const check = checkComponentsArray(obj.components, obj?.id)
    if (!check.ok) return check
    if (obj.status !== undefined && obj.status !== check.status) {
      return {
        ok: false,
        code: OBJECT_RESULT_STATUS_CONFLICT,
        message: `object "${obj.id}" status "${obj.status}" conflicts with the status derived `
          + `from its components[] ("${check.status}")`,
      }
    }
  }
  return { ok: true, status: result.status }
}

// Effect boundary: raise `check`'s rejection as an Error carrying its stable `.code` — the
// same shape RESULT_INVALID/V2_MANIFEST_REQUIRED already use, so every caller (CLI, tests)
// dispatches on `err.code` alone.
export function throwIfRejected(check) {
  if (check.ok) return
  const err = new Error(`${check.code}: ${check.message}`)
  err.code = check.code
  throw err
}
