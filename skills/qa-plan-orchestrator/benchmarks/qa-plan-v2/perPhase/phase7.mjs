/**
 * phase7 evaluator — finalization.
 *
 * Phase 7 is mostly a copy-and-record step: pick the best draft, copy to
 * `qa_plan_final.md`, write `finalization_record_<id>.md` and
 * `final_plan_summary_<id>.md`. Cheap structural checks here are about
 * whether the records actually got written, not about content quality.
 *
 * Quality of the final plan itself is covered by phase 6's validators.
 */
import { join } from 'node:path'
import { contextPath, readTextIfExists, relativeTo, statIfExists } from './shared/readArtifact.mjs'

function hasSourceLine(content) {
  return /^\s*-\s+Source:\s+\S+/m.test(String(content || ''))
}

export async function evaluate({ runDir, featureId }) {
  const finalPath = join(runDir, 'qa_plan_final.md')
  const recordPath = contextPath(runDir, `finalization_record_${featureId}.md`)
  const summaryPath = contextPath(runDir, `final_plan_summary_${featureId}.md`)

  const [finalContent, recordContent, summaryContent, finalStat] = await Promise.all([
    readTextIfExists(finalPath),
    readTextIfExists(recordPath),
    readTextIfExists(summaryPath),
    statIfExists(finalPath),
  ])

  const validators = []
  const artifact_paths = []
  let missing = false

  if (!finalContent) {
    validators.push({ name: 'qa_plan_final_present', ok: false, failures: [`Missing: ${relativeTo(runDir, finalPath)}`] })
    missing = true
  } else {
    validators.push({ name: 'qa_plan_final_present', ok: true, failures: [] })
    validators.push({
      name: 'qa_plan_final_non_empty',
      ok: finalContent.trim().length > 0,
      failures: finalContent.trim().length > 0 ? [] : ['qa_plan_final.md is empty'],
    })
    artifact_paths.push(relativeTo(runDir, finalPath))
  }

  if (!recordContent) {
    validators.push({ name: 'finalization_record_present', ok: false, failures: [`Missing: ${relativeTo(runDir, recordPath)}`] })
    missing = true
  } else {
    validators.push({ name: 'finalization_record_present', ok: true, failures: [] })
    validators.push({
      name: 'finalization_record_has_source',
      ok: hasSourceLine(recordContent),
      failures: hasSourceLine(recordContent) ? [] : ['finalization_record missing "- Source: <path>" line'],
    })
    artifact_paths.push(relativeTo(runDir, recordPath))
  }

  if (!summaryContent) {
    validators.push({ name: 'final_plan_summary_present', ok: false, failures: [`Missing: ${relativeTo(runDir, summaryPath)}`] })
    missing = true
  } else {
    validators.push({ name: 'final_plan_summary_present', ok: true, failures: [] })
    artifact_paths.push(relativeTo(runDir, summaryPath))
  }

  return {
    phase: 'phase7',
    missing,
    quantitative: {
      qa_plan_final_byte_size: finalContent ? finalContent.length : 0,
      qa_plan_final_line_count: finalContent ? finalContent.split('\n').length : 0,
      finalization_record_byte_size: recordContent ? recordContent.length : 0,
      final_plan_summary_byte_size: summaryContent ? summaryContent.length : 0,
      qa_plan_final_mtime: finalStat ? finalStat.mtime.toISOString() : null,
    },
    validators,
    artifact_paths,
    notes: [],
  }
}
