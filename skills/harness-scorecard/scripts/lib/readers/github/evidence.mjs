// Positive defect evidence (METRICS-CATALOG §6): merged PRs in any mstr-kiai/* repo whose TITLE names
// the key. Pure. GitHub search also matches bodies and near-misses, so each hit is re-checked with the
// shared Jira-key extractor: `BCIN-10706_02` is a TC id under the key and `BCIN-107060` another key.
// QAC- keys link PRs to TCs and are never defects, so they are never searched.
import { extractJiraKeys } from '../shared/jiraKeys.mjs'

const OWNER = 'mstr-kiai'
const isQac = (key) => key.startsWith('QAC-')

const namesKey = (key) => (hit) =>
  (hit.repository?.nameWithOwner ?? '').startsWith(`${OWNER}/`) && extractJiraKeys(hit.title).includes(key)

export const evidenceFor = (key, hits, checkedAt) => {
  const prs = hits.filter(namesKey(key)).map((hit) => ({ repo: hit.repository.nameWithOwner, number: hit.number }))
  return { mergedPrs: prs.length, prs, checkedAt }
}

export const keysToSearch = (defectKeys, evidenceCache) =>
  [...new Set(defectKeys)].filter((key) => !isQac(key) && !Object.hasOwn(evidenceCache, key))

export const cachedEvidence = (defectKeys, evidenceCache) =>
  Object.fromEntries([...new Set(defectKeys)].filter((key) => !isQac(key) && Object.hasOwn(evidenceCache, key))
    .map((key) => [key, evidenceCache[key]]))
