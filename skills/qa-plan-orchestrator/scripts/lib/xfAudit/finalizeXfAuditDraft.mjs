// Audit finalization (batch-6). Extracted out of runPhase4_5.mjs: applies
// the validated auditJson to the draft, writes the new phase4_5 draft, the
// telemetry summary, and invariants.json. Returns { draftOutPath, round } so
// the caller can advance task state.
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { writeJsonAtomic, writeFileAtomic } from '../../../../../lib/json-io.mjs'
import { stripTrailingUsageSection } from '../generator/stripTrailingUsageSection.mjs'
import { getNextPhaseRound } from '../workflowState/phaseOrder.mjs'
import { applyXfAudit, summarizeAudit, countVerdictDrift } from './xfAuditTransformer.mjs'
import { emitInvariantsJson } from './xfInvariants.mjs'

export async function finalizeXfAuditDraft({ runDir, auditJson, projectedReservoir, draftMarkdown, priorXfAuditRaw, startedAt, task }) {
  const priorAuditJson = priorXfAuditRaw ? safeJsonParse(priorXfAuditRaw) : null
  const drift = countVerdictDrift(auditJson, priorAuditJson)
  const transformed = applyXfAudit({
    auditJson,
    reservoir: projectedReservoir,
    draftMarkdown: stripTrailingUsageSection(draftMarkdown),
    priorAuditJson,
    now: new Date(),
  })
  // D3 (discovered-defects.md): this throw is unreachable through the real
  // entrypoint — the only error source that could produce
  // PHASE_4_5_TRANSFORM_FAILED re-runs the exact same pure validation the
  // caller already performed one step above with identical inputs, so by the
  // time control reaches here the condition cannot hold. Recorded as dead
  // code and left in place deliberately (batch-6 is a structural refactor
  // only); preserved verbatim rather than silently tidied away.
  if (transformed.errors.length > 0) {
    throw new Error(`PHASE_4_5_TRANSFORM_FAILED: ${transformed.errors.join('; ')}`)
  }

  // Write new draft.
  const round = getNextPhaseRound(task, 'phase4_5') || 1
  const draftOutPath = join(runDir, 'drafts', `qa_plan_phase4_5_r${round}.md`)
  await mkdir(join(runDir, 'drafts'), { recursive: true })
  await writeFileAtomic(draftOutPath, stripTrailingUsageSection(transformed.appendsToDraft[0].content))

  // Write telemetry summary.
  const wallClockMs = Date.now() - startedAt
  const summary = { ...summarizeAudit(auditJson, { wallClockMs, driftCount: drift }) }
  await writeJsonAtomic(join(runDir, 'xf_audit_summary.json'), summary)

  // Emit invariants.json (APPLIED-only oracle for the executor).
  await emitInvariantsJson(runDir, { auditJson, reservoir: projectedReservoir })

  return { draftOutPath, round }
}

// Parses a JSON string. Returns null only for the explicit `null` sentinel that
// the caller may supply for "no prior audit"; otherwise propagates parse errors.
// Distinguishing "no prior" (null sentinel) from "corrupted prior" (parse failure)
// matters because the latter is a real bug worth surfacing.
function safeJsonParse(s) {
  if (s == null) return null
  return JSON.parse(s)
}
