// READ side of the strategy-object-inventory integration for qa-browser-test.
//
// Resolves reusable existing objects for a feature so Stage 2's dep-classifier can mark them
// `created: true, reused_from_inventory: true` instead of re-creating them (the seed block is
// built by lib/inventorySeedBlock.mjs). Mirrors inventorySyncHook.mjs (the WRITE side).
//
// Best-effort and NON-FATAL: a missing env URL, a missing/disabled inventory, or any query error
// degrades to [] and never breaks Stage 2.
import { queryVerb } from '../../../strategy-object-inventory/scripts/lib/verbs.mjs'
import { envIdFromUrl } from '../../../../lib/env-id.mjs'

const URL_ROLE_ORDER = ['bi_web', 'library', 'webstation']

// Pure: first configured URL across roles (bi_web -> library -> webstation), or null.
export function pickEnvUrl(envInfo) {
  const envs = envInfo?.envs
  if (!envs) return null
  for (const role of URL_ROLE_ORDER) {
    const urls = envs[role]?.urls
    if (urls) {
      const first = Object.values(urls).find((u) => typeof u === 'string' && u)
      if (first) return first
    }
  }
  return null
}

// Best-effort: query the inventory for objects tagged with this feature/issue key.
// Returns [] on any failure (no env URL, missing inventory file, query error).
export async function resolveInventoryMatches({ issueKey, envInfo, repoRoot }) {
  try {
    if (!issueKey) return []
    const url = pickEnvUrl(envInfo)
    if (!url) return []
    const envId = envIdFromUrl(url)
    return await queryVerb({ repoRoot, envId, filter: { feature: issueKey } })
  } catch (err) {
    console.warn(`[inventory-read] resolveInventoryMatches degraded to []: ${err.message}`)
    return []
  }
}
