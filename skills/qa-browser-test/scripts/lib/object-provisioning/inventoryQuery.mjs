// READ side of the strategy-object-inventory integration for qa-browser-test.
//
// Resolves reusable existing objects for a feature so Stage 2's dep-classifier can mark them
// `created: true, reused_from_inventory: true` instead of re-creating them (the seed block is
// built by lib/inventorySeedBlock.mjs). Mirrors inventorySyncHook.mjs (the WRITE side).
//
// When an environment is given, the search looks across the WHOLE env inventory — objects tagged
// with this feature PLUS objects whose name/folder match the Stage-2 plan's `## Pre-Requisites`
// fixtures — not only feature-tagged objects. Mirrors qa-plan-orchestrator Phase 7
// (objectsManifestEmitter.resolveInventoryMatches) via the shared lib/inventoryMatchPlan helper.
//
// Best-effort and NON-FATAL: a missing env URL, a missing/disabled inventory, or any query error
// degrades to [] and never breaks Stage 2.
import { queryVerb } from '../../../../strategy-object-inventory/scripts/lib/verbs.mjs'
import { envIdFromUrl } from '../../../../../lib/env-id.mjs'
import { buildInventoryKeywords, mergeInventoryMatches } from '../../../../../lib/inventoryMatchPlan.mjs'

const URL_ROLE_ORDER = ['bi_web', 'library', 'webstation']

// Cap on reuse candidates fed to the classifier — bounds the seed block / prompt size.
const INVENTORY_MATCH_LIMIT = 30

// Pure: first configured URL across roles (bi_web -> library -> webstation), or null.
export function pickEnvUrl(envInfo) {
  const raw = [envInfo?.QA_APP_URL, envInfo?.QA_LIBRARY_DEFAULT_URL]
    .find((url) => typeof url === 'string' && url)
  if (raw) return raw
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

// Best-effort: search the env inventory for reusable objects. Merges two candidate groups,
// feature-first: (1) objects tagged with this feature/issue key, (2) objects across the whole env
// whose name/folder overlap the plan's Pre-Requisites fixture keywords. Returns [] on any failure
// (no issueKey, no env URL, missing inventory file, query error) so Stage 2 never breaks.
export async function resolveInventoryMatches({ issueKey, planText = '', envInfo, repoRoot }) {
  try {
    if (!issueKey) return []
    const url = pickEnvUrl(envInfo)
    if (!url) return []
    const envId = envIdFromUrl(url)
    const featureMatches = await queryVerb({ repoRoot, envId, filter: { feature: issueKey, limit: INVENTORY_MATCH_LIMIT } })
    const keywords = buildInventoryKeywords(issueKey, planText)
    const keywordMatches = keywords
      ? await queryVerb({ repoRoot, envId, filter: { keywords, limit: INVENTORY_MATCH_LIMIT } })
      : []
    return mergeInventoryMatches([featureMatches, keywordMatches], INVENTORY_MATCH_LIMIT)
  } catch (err) {
    console.warn(`[inventory-read] resolveInventoryMatches degraded to []: ${err.message}`)
    return []
  }
}
