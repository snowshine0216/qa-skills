import { getJiraConfig } from '../../../../../lib/env.mjs'
import { fetchTreeMembers } from '../evidence/backtestCutoffIO.mjs'
import { preparePhase1KeyInventory } from '../evidence/phase1KeyInventory.mjs'
import { LIVE_ALWAYS_RECAPTURE_FAMILIES } from './evidenceRedispatchPolicy.mjs'

function jiraConfigOrNull() {
  try {
    return getJiraConfig()
  } catch {
    return null
  }
}

export async function fetchRefinePhase1Tree({ featureId, extraKeys }) {
  const config = jiraConfigOrNull()
  return config
    ? fetchTreeMembers({ featureId, extraKeys, config })
    : { members: [], failures: [{ scope: 'credentials', reason: 'jira credentials absent — cannot prepare phase-1 key inventory' }] }
}

function exclusionsFromInventory(inventory) {
  return {
    status: inventory.status,
    rows: inventory.rows || [],
    excludedKeys: inventory.excluded_keys || [],
    includedKeys: inventory.retained_keys || [],
    unresolved: (inventory.rows || []).filter((row) => row.note?.includes('not verified')).map(({ key }) => key),
    failures: (inventory.gaps || []).map((reason) => ({ scope: 'inventory', reason })),
    asOf: inventory.as_of ?? null,
    excludeDefects: Boolean(inventory.exclude_defects),
  }
}

export function keySetFromInventory(inventory) {
  if (!inventory) return {}
  return {
    linkedKeys: [...(inventory.retained_keys || [])],
    backtestExclusions: exclusionsFromInventory(inventory),
  }
}

export function needsInventoryRefresh(frozenBound, generator, selected) {
  if (frozenBound || generator === 'comprehensive') return false
  return selected.some((family) => LIVE_ALWAYS_RECAPTURE_FAMILIES.includes(family))
}

export async function refreshRefineKeyInventory({ featureId, runDir, task, fetchTree = fetchRefinePhase1Tree }) {
  return preparePhase1KeyInventory({ featureId, runDir, task, fetchTree })
}
