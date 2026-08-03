// Phase-1 sibling-plan lane: metadata backfill + deterministic sibling-plan
// retrieval — moved out of runPhase.mjs (batch-8, spawn/CLI domain seam).
// Sole caller is spawnPhase1Agents. backfillAndRetrieveSiblings was part of
// this module's public export surface — re-exported from runPhase.mjs
// (facade).
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { normalizeSiblingMetadata } from '../sibling/metadataNormalize.mjs'
import { runSiblingRetrieval } from '../sibling/retrieve.mjs'
import { resolveDefaultConfluenceDeps } from '../sibling/confluenceDeps.mjs'
import { buildDisabledSiblingManifest } from '../sibling/manifest.mjs'
import { resolveSiblingPlanMode } from '../sibling/mode.mjs'

// I/O: reads a Phase-1 Jira context artifact, degrading a missing/unreadable
// file to '' rather than throwing (spec §4 — normalizeSiblingMetadata treats
// an absent artifact as "source unavailable", not a hard failure).
async function readArtifactTextOrEmpty(path) {
  try {
    return await readFile(path, 'utf8')
  } catch {
    return ''
  }
}

// Backfills task.json's feature_summary/jira_labels/jira_components +
// sibling_retrieval_metadata from the on-disk Jira artifacts (spec §4) and
// persists the merge via the atomic writer BEFORE retrieval runs, so the
// backfill survives even if retrieval itself fails. Read-modify-write:
// `freshState.task` is never mutated, only spread into a new object.
async function backfillSiblingTaskPatch(featureId, runDir, freshState) {
  const jiraIssueText = await readArtifactTextOrEmpty(join(runDir, 'context', `jira_issue_${featureId}.md`))
  const relatedIssuesText = await readArtifactTextOrEmpty(join(runDir, 'context', `jira_related_issues_${featureId}.md`))
  const normalized = normalizeSiblingMetadata({ task: freshState.task, jiraIssueText, relatedIssuesText })
  const updatedTask = { ...freshState.task, ...normalized.taskPatch }
  await writeJsonAtomic(freshState.taskPath, updatedTask)
  return { updatedTask, jiraIssueText, relatedIssuesText }
}

// Phase-1 sibling lane (spec §3/§4, plan Task 15): metadata backfill +
// deterministic sibling-plan retrieval, replacing the legacy
// deriveSiblingMatchTerms + fetchSiblingPlans block. `deps` is an internal
// test seam beyond the production `(featureId, runDir, freshState, env)`
// signature — production call sites always resolve it from `env`.
async function disabledManifest(featureId, runDir, modeSource) {
  const path = join(runDir, 'context', `sibling_plans_${featureId}`, '_fetch.json')
  const existing = await readJson(path, null)
  if (existing?.schema_version === 3 && existing?.outcome === 'disabled') return existing
  const manifest = buildDisabledSiblingManifest({ modeSource })
  await writeJsonAtomic(path, manifest)
  return manifest
}

export async function backfillAndRetrieveSiblings(featureId, runDir, freshState, env = {}, deps) {
  const { updatedTask, jiraIssueText, relatedIssuesText } = await backfillSiblingTaskPatch(featureId, runDir, freshState)
  const mode = resolveSiblingPlanMode(env)
  if (mode.warning) console.warn(`[phase1] ${mode.warning}`)
  if (!mode.enabled) return { updatedTask, manifest: await disabledManifest(featureId, runDir, mode.modeSource) }
  const retrievalDeps = deps ?? resolveDefaultConfluenceDeps(env)
  const { manifest } = await runSiblingRetrieval({
    featureId,
    runDir,
    task: updatedTask,
    jiraIssueText,
    relatedIssuesText,
    indexPageId: '4895441192',
    env,
    deps: retrievalDeps,
  })
  return { updatedTask, manifest }
}
