// Batch-8 extraction from runPhase.mjs: the request-fulfillment tracking
// primitives shared by runPhase0/runPhase2/postValidatePhase1/postValidatePhase3
// (per-phase progress updates) and runPhase7 (the finalization-time gate).
// Moved verbatim, no behavior change.
import { readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileExists, parseJsonNamed, writeJson } from '../../../../../lib/json-io.mjs'
import { buildRequestFulfillmentModel } from './requestModel.mjs'
import { validateRequestFulfillmentStatus } from '../context/contextRequestFulfillmentContract.mjs'

export function renderRequestFulfillmentMarkdown(document) {
  const rows = document.requirements.map((requirement) => {
    return `| ${requirement.requirement_id} | ${requirement.required_phase} | ${requirement.status} | \`${(requirement.required_artifacts || []).join(', ')}\` | \`${(requirement.evidence_artifacts || []).join(', ')}\` | ${requirement.blocker_or_waiver_reason || '—'} |`
  }).join('\n')
  return `# Request Fulfillment — ${document.feature_id}

| Requirement ID | Phase | Status | Required Artifacts | Evidence Artifacts | Blocker / Waiver |
|---|---|---|---|---|---|
${rows}
`
}

export async function loadRequestFulfillment(featureId, runDir) {
  const jsonPath = join(runDir, 'context', `request_fulfillment_${featureId}.json`)
  if (!(await fileExists(jsonPath))) return null
  return parseJsonNamed(await readFile(jsonPath, 'utf8'), jsonPath)
}

export function collectUnsatisfiedBlockingRequirements(document) {
  const requirements = Array.isArray(document?.requirements) ? document.requirements : []
  return requirements
    .filter((requirement) => requirement.blocking_on_missing)
    .filter((requirement) => !isResolvedRequestStatus(requirement.status))
    .map((requirement) => requirement.requirement_id)
}

export async function updateRequestFulfillmentForPhase(state, phaseId, executionLog = []) {
  const featureId = state.task.feature_id
  const runDir = dirname(state.taskPath)
  const jsonPath = join(runDir, 'context', `request_fulfillment_${featureId}.json`)
  const markdownPath = join(runDir, 'context', `request_fulfillment_${featureId}.md`)
  const document = (await fileExists(jsonPath))
    ? parseJsonNamed(await readFile(jsonPath, 'utf8'), jsonPath)
    : buildRequestFulfillmentModel(state.task, featureId)
  const requirements = Array.isArray(document.requirements) ? document.requirements : []
  for (const requirement of requirements) {
    if (String(requirement.required_phase || '').trim().toLowerCase() !== phaseId) continue
    const requiredArtifacts = Array.isArray(requirement.required_artifacts) ? requirement.required_artifacts : []
    const evidenceArtifacts = []
    for (const artifactPath of requiredArtifacts) {
      if (await fileExists(join(runDir, artifactPath))) evidenceArtifacts.push(artifactPath)
    }
    if (evidenceArtifacts.length === requiredArtifacts.length) {
      requirement.status = 'satisfied'
      requirement.evidence_artifacts = evidenceArtifacts
      requirement.blocker_or_waiver_reason = ''
    }
  }
  document.generated_at = new Date().toISOString()
  state.run.request_execution_log = mergeExecutionLog(state.run.request_execution_log, executionLog)
  state.run.request_fulfillment_generated_at = document.generated_at
  state.run.unsatisfied_request_requirements = requirements
    .filter((requirement) => requirement.blocking_on_missing)
    .filter((requirement) => !isResolvedRequestStatus(requirement.status))
    .map((requirement) => requirement.requirement_id)
  await writeJson(jsonPath, document)
  await writeFile(markdownPath, renderRequestFulfillmentMarkdown(document), 'utf8')
}

export function mergeExecutionLog(existing, additions) {
  const current = Array.isArray(existing) ? [...existing] : []
  for (const addition of additions) {
    const fingerprint = JSON.stringify(addition)
    if (!current.some((entry) => JSON.stringify(entry) === fingerprint)) {
      current.push(addition)
    }
  }
  return current
}

export function mergeRequestFulfillment(nextDocument, existingDocument) {
  if (!existingDocument || !Array.isArray(existingDocument.requirements)) return nextDocument
  const priorById = new Map(
    existingDocument.requirements.map((requirement) => [String(requirement.requirement_id || '').trim(), requirement])
  )
  nextDocument.requirements = nextDocument.requirements.map((requirement) => {
    const previous = priorById.get(String(requirement.requirement_id || '').trim())
    if (!previous) return requirement
    return {
      ...requirement,
      status: previous.status || requirement.status,
      evidence_artifacts: Array.isArray(previous.evidence_artifacts) ? previous.evidence_artifacts : requirement.evidence_artifacts,
      blocker_or_waiver_reason: previous.blocker_or_waiver_reason || requirement.blocker_or_waiver_reason,
    }
  })
  return nextDocument
}

export async function assertRequestFulfillmentReady(featureId, runDir, run) {
  const jsonPath = join(runDir, 'context', `request_fulfillment_${featureId}.json`)
  if (!(await fileExists(jsonPath))) throw new Error(`Missing request fulfillment artifact: ${jsonPath}`)
  // Present-but-unreadable is its own halt, and phase 7 is where it bit: the
  // absence branch above names the path, so the parse branch has to as well.
  const document = parseJsonNamed(await readFile(jsonPath, 'utf8'), jsonPath)
  const requirements = Array.isArray(document.requirements) ? document.requirements : []
  for (const requirement of requirements) {
    if (String(requirement.status || '').trim().toLowerCase() !== 'satisfied') continue
    const artifacts = Array.isArray(requirement.evidence_artifacts)
      ? requirement.evidence_artifacts
      : Array.isArray(requirement.required_artifacts)
        ? requirement.required_artifacts
        : []
    for (const artifactPath of artifacts) {
      const absPath = join(runDir, String(artifactPath || '').trim())
      if (artifactPath && !(await fileExists(absPath))) {
        throw new Error(
          `Required artifact no longer exists (deleted or moved): ${artifactPath}. ` +
          `Cannot finalize without evidence for requirement ${requirement.requirement_id || 'unknown'}.`
        )
      }
    }
  }
  const unsatisfiedBlockingRequirements = collectUnsatisfiedBlockingRequirements(document)
  if (unsatisfiedBlockingRequirements.length > 0) {
    throw new Error(`Cannot finalize with unsatisfied blocking request requirements: ${unsatisfiedBlockingRequirements.join(', ')}`)
  }
  const validation = validateRequestFulfillmentStatus(document)
  if (!validation.ok) throw new Error(validation.failures.join('; '))
}

export function isResolvedRequestStatus(status) {
  return ['satisfied', 'blocked_with_reason', 'explicitly_waived_by_user'].includes(
    String(status || '').trim().toLowerCase()
  )
}

export async function buildFinalizationLineage(featureId, runDir) {
  const supportSummary = join(runDir, 'context', `supporting_issue_summary_${featureId}.md`)
  const researchSynthesis = join(runDir, 'context', `deep_research_synthesis_report_editor_${featureId}.md`)
  return {
    supporting: (await fileExists(supportSummary)) ? `- \`context/supporting_issue_summary_${featureId}.md\`` : '- none',
    research: (await fileExists(researchSynthesis)) ? `- \`context/deep_research_synthesis_report_editor_${featureId}.md\`` : '- none',
  }
}
