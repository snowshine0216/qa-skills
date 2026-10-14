// I/O: XF pattern selection BEFORE the outline on the simplified path (ADR
// 0037, issue #963). Cross-functional patterns are planned, not inserted after
// drafting: retrieval + the qa-xf-auditor selection run here, against the
// coverage brief instead of a draft, and every APPLIED pattern becomes an
// assignable outline evidence item (normally placed under X-Func).
//
// xf_audit.json, xf_audit_summary.json and invariants.json are written with the
// same schema as phase 4.5; phase 4.5 itself then only passes the draft through
// (no section created, no scenario inserted).
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { buildXfAuditorInputs } from './buildXfAuditorInputs.mjs'
import { readOptionalFile } from './xfAuditArtifactIO.mjs'
import { retrieveReservoirEntries } from './resolveXfReservoir.mjs'
import { resolveAuditJson } from './dispatchXfAuditor.mjs'
import { summarizeAudit } from './xfAuditTransformer.mjs'
import { emitInvariantsJson } from './xfInvariants.mjs'
import { isXfAuditDisabledByCli, isXfAuditEnabled } from './xfAuditEnv.mjs'
import { xfSelectionPath } from '../outline/outlineEvidence.mjs'

async function readSelection(path) {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch (error) {
    if (error?.code === 'ENOENT') return null
    throw new Error(`XF_SELECTION_CORRUPT: ${path} is not valid JSON`)
  }
}

async function featureBundle({ featureId, runDir, task }) {
  const briefMarkdown = (await readOptionalFile(join(runDir, 'coverage_brief.md'))) || ''
  const priorXfAuditRaw = await readOptionalFile(join(runDir, 'xf_audit.json'))
  const bundle = buildXfAuditorInputs({
    issueKey: featureId,
    jiraSummary: task.feature_summary || '', jiraDescription: task.feature_description || '',
    jiraLabels: task.jira_labels || [], jiraComponents: task.jira_components || [],
    draftMarkdown: briefMarkdown,
    coverageLedgerText: await readOptionalFile(join(runDir, 'context', `coverage_ledger_${featureId}.md`)),
    priorXfAuditJson: priorXfAuditRaw,
    phase1Keywords: await readOptionalFile(join(runDir, 'context', `source_family_analysis_${featureId}.md`)),
  })
  return { briefMarkdown, bundle, priorXfAuditRaw }
}

async function writeAuditArtifacts({ runDir, auditJson, reservoir, startedAt }) {
  await writeJsonAtomic(join(runDir, 'xf_audit.json'), auditJson)
  await writeJsonAtomic(join(runDir, 'xf_audit_summary.json'), summarizeAudit(auditJson, { wallClockMs: Date.now() - startedAt, driftCount: 0 }))
  await emitInvariantsJson(runDir, { auditJson, reservoir })
}

const selectedPatterns = (auditJson) => (auditJson.verdicts || [])
  .filter((v) => v.verdict === 'APPLIED')
  .map((v) => ({ id: v.pattern_id, title: v.title ?? v.pattern_id, target_category: v.target_category }))

/** Run (or reuse) the XF selection. Returns the selection document. */
export async function runXfSelectionBeforeOutline({ featureId, runDir, state, env = process.env, dependencies = {} }) {
  const path = xfSelectionPath(runDir, featureId)
  const existing = await readSelection(path)
  if (existing) return existing
  const startedAt = Date.now()
  let selection
  if (!isXfAuditEnabled(env) || isXfAuditDisabledByCli(env)) {
    selection = { schema_version: 1, feature_key: featureId, status: 'disabled', selected: [] }
  } else {
    const { briefMarkdown, bundle, priorXfAuditRaw } = await featureBundle({ featureId, runDir, task: state.task })
    const reservoir = await retrieveReservoirEntries({ featureContextBundle: bundle, featureId, runDir, state, ...dependencies })
    if (reservoir.status !== 'ok') {
      const auditJson = {
        schema_version: 1, feature_key: featureId, reservoir_size: 0, verdicts: [], reservoir_status: reservoir.status,
        ...(reservoir.status === 'failed' && reservoir.failure ? { reservoir_failure: reservoir.failure } : {}),
      }
      await writeAuditArtifacts({ runDir, auditJson, reservoir: [], startedAt })
      selection = { schema_version: 1, feature_key: featureId, status: reservoir.status, selected: [] }
    } else {
      const auditJson = await resolveAuditJson({
        runDir, featureId, task: state.task, draftMarkdown: briefMarkdown,
        featureContextBundle: bundle, projectedReservoir: reservoir.entries, priorXfAuditRaw,
      })
      await writeAuditArtifacts({ runDir, auditJson, reservoir: reservoir.entries, startedAt })
      selection = { schema_version: 1, feature_key: featureId, status: 'ok', selected: selectedPatterns(auditJson) }
    }
  }
  await writeJsonAtomic(path, selection)
  return selection
}
