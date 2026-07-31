// Auditor dispatch-or-resume (batch-6). Extracted out of runPhase4_5.mjs.
//
// SIGNAL PROTOCOL: runSingleAgent throws OrchestratorSpawnSignal under
// orchestrator dispatch (spawnAgents.mjs), which runPhaseCli relays as
// SPAWN_MANIFEST. There is deliberately NO try/catch around the runSingleAgent
// call below — the throw must propagate through this function, through
// runPhase4_5, and out to runPhaseCli unmodified. Control returns here only
// after --resume, once the manifest's output file exists.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { getNextPhaseRound } from '../workflowState/phaseOrder.mjs'
import { runSingleAgent } from '../spawnAgents.mjs'
import { buildXfAuditorPrompt } from './buildXfAuditorPrompt.mjs'
import { validateAuditShape } from './xfAuditTransformer.mjs'
import { loadExistingAuditOrThrow } from './xfAuditArtifactIO.mjs'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'

/**
 * Resumes an already-dispatched, valid xf_audit.json, or dispatches
 * qa-xf-auditor and reads back its output. Always validates the resulting
 * shape against `projectedReservoir` before returning it.
 */
export async function resolveAuditJson({ runDir, featureId, task, draftMarkdown, featureContextBundle, projectedReservoir, priorXfAuditRaw }) {
  // --resume detection: if xf_audit.json already exists & valid, skip dispatch.
  // A *corrupt* audit must NOT silently re-dispatch (the previous behavior would
  // overwrite the corrupted file with no operator signal). Fail loudly so the
  // operator can investigate truncated writes / disk-full / stray BOMs.
  const auditPath = join(runDir, 'xf_audit.json')
  let auditJson = loadExistingAuditOrThrow(auditPath)

  if (!auditJson) {
    const outputFile = auditPath
    const prompt = buildXfAuditorPrompt({
      draftMarkdown,
      featureContextBundle,
      reservoir: projectedReservoir,
      priorXfAuditJson: priorXfAuditRaw || null,
      outputFile,
      scenarioCap: 5,
    })
    const round = getNextPhaseRound(task, 'phase4_5') || 1
    const agentId = `xf-audit-${featureId}-r${round}`
    await runSingleAgent(agentId, prompt, outputFile, { phaseId: 'phase4_5', runDir, agentName: 'qa-xf-auditor', timeout: 90_000 })
    // Under orchestrator dispatch the call throws OrchestratorSpawnSignal which
    // runPhaseCli relays as SPAWN_MANIFEST. Control returns here only after --resume.
    auditJson = JSON.parse(await readFile(auditPath, 'utf8'))
  }

  const normalizedAudit = projectedReservoir.length > 0
    ? { ...auditJson, reservoir_status: 'ok' }
    : auditJson

  // Validate before transforming.
  const validation = validateAuditShape(normalizedAudit, projectedReservoir)
  if (!validation.ok) {
    throw new Error(`PHASE_4_5_INVALID_AUDIT: ${validation.errors.join('; ')}\nExpected at ${auditPath}; feature ${featureId}; re-run with --resume after the auditor produces a corrected file.`)
  }

  if (normalizedAudit.reservoir_status !== auditJson.reservoir_status) {
    await writeJsonAtomic(auditPath, normalizedAudit)
  }

  return normalizedAudit
}
