import { join } from 'node:path'
import { RUN_REPORT_FILENAME } from '../../../../../lib/run-trace/reportIo.mjs'
import { plannerManifestPath } from '../analyze/buildPlannerManifest.mjs'
import { contractValidationPath } from '../analyze/persistValidation.mjs'
import {
  authorCoverageReceiptPath,
  authorDiffPath,
  authorManifestPath,
  authorPromptPath,
  authorReceiptPath,
  authorValidationPath,
} from '../author/artifactPaths.mjs'
import { bindMapDest } from '../bind/confirmBind.mjs'
import { ciTriggerPath } from '../ci/persistTrigger.mjs'
import {
  automationPlanPath,
  automationRequirementsPath,
  bindRequirementsPath,
  contractDraftPath,
  contractPath,
  historyContractPath,
  historyPlanPath,
  planFeedbackMarkdownPath,
  planFeedbackMetaPath,
  sourceInventoryPath,
} from '../contract/paths.mjs'
import { LOCAL_RUN_RECEIPT } from '../local-run/writeReceipt.mjs'
import { reuseEvidencePath } from '../../../../../lib/wdio/reuse/readReuseEvidence.mjs'
import { reusePreeditPath } from '../../../../../lib/wdio/reuse/reuseAuthorization.mjs'

function row(direction, path, declared) {
  if (!path) return null
  return { direction, path, declared: declared !== false }
}

function present(value) {
  const text = String(value ?? '').trim()
  return text || null
}

function feedbackRound(task) {
  const round = Number(task?.plan_feedback_round)
  return Number.isInteger(round) && round > 0 ? round : 0
}

function analyzeRows(runDir, task) {
  return [
    row('in', present(task.qa_plan), true),
    row('in', automationRequirementsPath(runDir), true),
    row('out', contractDraftPath(runDir), true),
    row('out', sourceInventoryPath(runDir), true),
    row('out', reuseEvidencePath(runDir), true),
    row('out', plannerManifestPath(runDir), false),
    row('out', contractValidationPath(runDir), false),
  ].filter(Boolean)
}

function planRows(runDir, task) {
  const round = feedbackRound(task)
  return [
    row('in', contractPath(runDir), true),
    row('in', reuseEvidencePath(runDir), true),
    row('out', automationPlanPath(runDir), true),
    ...(round > 0 ? [
      row('in', planFeedbackMarkdownPath(runDir, round), true),
      row('in', planFeedbackMetaPath(runDir, round), true),
      row('in', historyContractPath(runDir, round), true),
      row('in', historyPlanPath(runDir, round), true),
    ] : []),
  ].filter(Boolean)
}

function bindRows(runDir, bindRequired) {
  return [
    row('out', bindRequirementsPath(runDir), true),
    ...(bindRequired ? [row('out', bindMapDest(runDir), true)] : []),
  ].filter(Boolean)
}

function authorRows(runDir) {
  return [
    row('in', contractPath(runDir), true),
    row('in', sourceInventoryPath(runDir), true),
    row('in', reuseEvidencePath(runDir), true),
    row('out', reusePreeditPath(runDir), true),
    row('out', authorManifestPath(runDir), true),
    row('out', authorPromptPath(runDir), true),
    row('out', authorReceiptPath(runDir), true),
    row('out', authorCoverageReceiptPath(runDir), true),
    row('out', authorDiffPath(runDir), true),
    row('out', authorValidationPath(runDir), true),
  ].filter(Boolean)
}

const TABLES = {
  analyze: (runDir, task) => analyzeRows(runDir, task),
  plan: (runDir, task) => planRows(runDir, task),
  bind: (runDir, _task, bindRequired) => bindRows(runDir, bindRequired),
  author: (runDir) => authorRows(runDir),
  local_run: (runDir) => [row('out', join(runDir, LOCAL_RUN_RECEIPT), true)].filter(Boolean),
  ci_job: (runDir) => [row('out', ciTriggerPath(runDir), false)].filter(Boolean),
  ci_run: (runDir) => [row('out', ciTriggerPath(runDir), false)].filter(Boolean),
}

/** Pure: `{ direction, path, declared }[]` for one stage. */
export function declaredStageIo({ stage, runDir, task = {}, bindRequired = false } = {}) {
  if (!stage || !runDir) return []
  const table = TABLES[stage]
  return table ? table(runDir, task || {}, bindRequired === true) : []
}

export function finalizeReportIo(runDir) {
  return [row('out', join(runDir, RUN_REPORT_FILENAME), true)].filter(Boolean)
}
