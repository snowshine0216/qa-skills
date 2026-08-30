// Draft-on-disk discovery and report-state classification (Batch 4 extraction from
// workflowState.mjs). syncTaskDraftState/updateLatestDraftMetadata reconcile task.json's
// latest-draft bookkeeping against what actually exists in drafts/ — the recovery path for a
// lost or stale task.json.
import { readdir } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { fileExists, readJson } from '../../../../../lib/json-io.mjs'
import { ROUND_TRACKED_PHASES } from './phaseOrder.mjs'

export function updateLatestDraftMetadata(task, filename, phaseId = null, options = {}) {
  const basenameValue = basename(filename)
  const versionMatch = basenameValue.match(/^qa_plan_v(\d+)\.md$/)
  if (versionMatch) {
    task.latest_draft_version = Number(versionMatch[1])
  }

  const phaseMatch = basenameValue.match(/^qa_plan_(phase\d+(?:_\d+)?[abc]?|subcategory)_r(\d+)(?:_repair_a\d+)?(?:_reconciled)?\.md$/)
  if (phaseMatch) {
    const normalizedPhase = phaseId || phaseMatch[1]
    task.latest_draft_phase = normalizedPhase
    task.latest_draft_path = filename
    if (options.stampRound !== false) {
      task[`${normalizedPhase}_round`] = Number(phaseMatch[2])
    }
    return
  }

  if (phaseId) {
    task.latest_draft_phase = phaseId
  }
  task.latest_draft_path = filename
}

async function safeReadDir(path) {
  try {
    return await readdir(path)
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
}

function normalizeDraftPhase(rawPhase) {
  return rawPhase === 'subcategory' ? 'phase4a' : rawPhase
}

function parseRoundFromDraftName(name) {
  const match = String(name || '').match(/_r(\d+)(?:_repair_a\d+)?(?:_reconciled)?\.md$/)
  return match ? Number(match[1]) : 0
}

async function listLatestDraftsByPhase(runDir) {
  const draftsDir = join(runDir, 'drafts')
  const entries = await safeReadDir(draftsDir)
  const latest = new Map()

  for (const name of entries) {
    const match = name.match(/^qa_plan_(phase\d+(?:_\d+)?[abc]?|subcategory)_r(\d+)(?:_repair_a(\d+))?(_reconciled)?\.md$/)
    if (!match) continue
    const phaseId = normalizeDraftPhase(match[1])
    const round = Number(match[2])
    const current = latest.get(phaseId)
    const repair = Number(match[3] || 0)
    const reconciled = Boolean(match[4])
    if (reconciled && !(await fileExists(join(draftsDir, `${name}.accepted.json`)))) continue
    if (!current || round > current.round ||
      (round === current.round && reconciled && !current.reconciled) ||
      (round === current.round && reconciled === current.reconciled && repair > current.repair)) {
      latest.set(phaseId, {
        phaseId,
        round,
        repair,
        reconciled,
        relativePath: join('drafts', name),
      })
    }
  }

  return latest
}

// Pipeline order for latest-draft discovery (lost-task.json recovery). Includes
// phase4_5 (XF audit) between phase4b and phase5a so a post-XF draft is not
// silently passed over in favor of the older phase4b draft. Distinct from
// ROUND_TRACKED_PHASES, which drives *_disk_round bookkeeping (phase4_5 has no
// disk-round counter and is intentionally excluded there).
// Item 003 fix round 3 (finding 1): includes phase4c (between 4a and 4b, its pipeline slot)
// so lost-task.json recovery reconstructs the COMPRESSED draft instead of silently falling
// back to the pre-compress phase4a candidate when a run died right after 4c.
const DRAFT_DISCOVERY_ORDER = ['phase4a', 'phase4c', 'phase4b', 'phase4_5', 'phase5a', 'phase5b', 'phase6']

function findLatestDiscoveredDraft(draftsByPhase) {
  let latest = null
  for (const phaseId of DRAFT_DISCOVERY_ORDER) {
    const draft = draftsByPhase.get(phaseId)
    if (!draft) continue
    latest = draft
  }
  return latest
}

async function completedRepairRound(runDir, draft) {
  if (!draft?.repair) return null
  const state = await readJson(
    join(runDir, 'eval', `${draft.phaseId}_refactor_repairs_r${draft.round}.json`),
    null,
  )
  const expectedPath = join(runDir, draft.relativePath)
  const passed = state?.attempts?.some((attempt) =>
    attempt.status === 'passed' && attempt.output_draft_path === expectedPath)
  if (state?.status !== 'completed' || state.output_draft_path !== expectedPath || !passed) return null
  return draft.round
}

export async function syncTaskDraftState(task, runDir) {
  const draftsByPhase = await listLatestDraftsByPhase(runDir)

  const rerunPhase = String(task?.rerun_active_for_phase || '').trim().toLowerCase()

  for (const phaseId of ROUND_TRACKED_PHASES) {
    if (rerunPhase && rerunPhase === phaseId) continue // preserve orchestrator-set state during active rerun
    const key = `${phaseId}_disk_round`
    const existingDiskRound = Number(task?.[key] || 0)
    const discovered = draftsByPhase.get(phaseId)
    const discoveredRound = discovered?.round || 0
    task[key] = Math.max(existingDiskRound, discoveredRound)
    const repairRound = await completedRepairRound(runDir, discovered)
    if (repairRound !== null) {
      const roundKey = `${phaseId}_round`
      task[roundKey] = Math.max(Number(task[roundKey] || 0), repairRound)
    }
  }

  const latestPhase = String(task?.latest_draft_phase || '').trim()
  if (latestPhase && draftsByPhase.has(latestPhase)) {
    const currentName = basename(String(task?.latest_draft_path || ''))
    const currentRound = parseRoundFromDraftName(currentName)
    const discovered = draftsByPhase.get(latestPhase)
    const promoteReconciled = currentRound === discovered.round
      && discovered.reconciled
      && !currentName.endsWith('_reconciled.md')
    if ((currentRound < discovered.round || promoteReconciled)
      && !(rerunPhase && rerunPhase === latestPhase)) {
      task.latest_draft_path = discovered.relativePath
    }
    return task
  }

  if (!String(task?.latest_draft_path || '').trim()) {
    const latestDiscovered = findLatestDiscoveredDraft(draftsByPhase)
    if (latestDiscovered) {
      task.latest_draft_phase = latestDiscovered.phaseId
      task.latest_draft_path = latestDiscovered.relativePath
    }
  }

  return task
}

export async function classifyReportState(runDir) {
  const contextDir = join(runDir, 'context')
  const draftsDir = join(runDir, 'drafts')
  const finalExists = await fileExists(join(runDir, 'qa_plan_final.md'))
  if (finalExists) return 'FINAL_EXISTS'

  const draftFiles = await safeReadDir(draftsDir)
  if (draftFiles.some((name) => /^qa_plan_v\d+\.md$/.test(name) || /^qa_plan_(subcategory|phase\d+(?:_\d+)?[ab]?_r\d+)\.md$/.test(name) || /^qa_plan_phase[456](?:_\d+)?[ab]?_r\d+\.md$/.test(name) || /^qa_plan_subcategory_/.test(name))) {
    return 'DRAFT_EXISTS'
  }

  const contextFiles = await safeReadDir(contextDir)
  if (contextFiles.some((name) => name.endsWith('.md') || name.endsWith('.json'))) {
    return 'CONTEXT_ONLY'
  }

  return 'FRESH'
}
