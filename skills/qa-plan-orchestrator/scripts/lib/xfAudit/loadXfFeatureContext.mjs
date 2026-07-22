// Feature-context-bundle loading for phase 4.5 (batch-6). Extracted out of
// runPhase4_5.mjs: resolves the phase4b baseline draft, reads the optional
// prior-audit/coverage-ledger/source-family inputs, builds the §6.2
// feature_context_bundle, and writes the xf_feature_keyword_bag.json debug
// artifact operators read from <runDir>/.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { resolvePreviousDraftPath } from '../draftPaths/draftPathResolver.mjs'
import { buildXfAuditorInputs } from './buildXfAuditorInputs.mjs'
import { readOptionalFile } from './xfAuditArtifactIO.mjs'

/**
 * Resolves the phase4b draft, reads optional inputs, builds the auditor's
 * feature_context_bundle, and writes the xf_feature_keyword_bag.json debug
 * artifact. Returns { draftMarkdown, featureContextBundle, priorXfAuditRaw }.
 *
 * Catalog reindex is now performed once in Phase 0 (reindex + draft promotion,
 * before wiki retrieval). Phase 4.5 no longer runs its own cmd-reindex preflight;
 * loadRelevantKnowledge → retrieve() still does an in-process staleness rebuild as
 * a backstop, and a genuinely unavailable catalog surfaces as reservoir_status:
 * failed (source retrieval_returned_unavailable) via resolveXfReservoir.mjs.
 */
export async function loadFeatureContextBundle({ featureId, runDir, task }) {
  const draftPath = await resolvePreviousDraftPath(task, runDir, 'phase4_5')
  const draftMarkdown = await readFile(draftPath, 'utf8')

  const priorXfAuditRaw = await readOptionalFile(join(runDir, 'xf_audit.json'))
  const featureContextBundle = buildXfAuditorInputs({
    issueKey: featureId,
    jiraSummary: task.feature_summary || '',
    jiraDescription: task.feature_description || '',
    jiraLabels: task.jira_labels || [],
    jiraComponents: task.jira_components || [],
    draftMarkdown,
    coverageLedgerText: await readOptionalFile(join(runDir, 'context', `coverage_ledger_${featureId}.md`)),
    priorXfAuditJson: priorXfAuditRaw,
    phase1Keywords: await readOptionalFile(join(runDir, 'context', `source_family_analysis_${featureId}.md`)),
  })

  await writeJsonAtomic(join(runDir, 'xf_feature_keyword_bag.json'), {
    schema_version: 1,
    feature_key: featureId,
    sources_used: featureContextBundle.feature_keyword_bag_report.sources_used,
    keywords: featureContextBundle.feature_keyword_bag_report.keywords,
    keyword_count: featureContextBundle.feature_keyword_bag_report.keyword_count,
  })

  return { draftMarkdown, featureContextBundle, priorXfAuditRaw }
}
