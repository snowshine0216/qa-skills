const FAMILIES = Object.freeze(['jira', 'github', 'confluence', 'figma', 'wiki_knowledge', 'capability', 'knowledge_pack', 'deep_research', 'supplemental_research', 'xf_knowledge'])
const sha = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value)
const freeze = value => { if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.values(value).forEach(freeze); Object.freeze(value) } return value }
const immutable = value => freeze(structuredClone(value))
const validFile = file => typeof file?.path === 'string' && sha(file.sha256)
const justified = family => family?.status === 'not_applicable' && typeof family.reason === 'string' && family.reason.trim().length >= 8
const frozen = family => family?.status === 'frozen' && Array.isArray(family.files) && family.files.length > 0
const designRule = (lock, name, family) => {
  if (!['confluence', 'figma'].includes(name)) return true
  if (lock.lane === 'cutoff_clean') return justified(family)
  if (name === 'confluence') return frozen(family)
  if (lock.case_id === 'BCFR-4963') return frozen(family) || justified(family)
  return frozen(family)
}
const githubRows = github => Array.isArray(github?.search_ledger) && Array.isArray(github?.included_ledger) && Array.isArray(github?.excluded_ledger)
const EXCLUSIONS = new Set(['excluded_defect', 'excluded_mixed_defect', 'excluded_unmerged', 'open_non_citable'])
const legacyPartition = github => {
  const keys = github.search_ledger.map(row => row?.key); const rows = [...github.included_ledger, ...github.excluded_ledger]
  return keys.every(key => typeof key === 'string' && rows.filter(row => row?.key === key).length === 1)
}
const catalogPartition = github => {
  const rows = [...github.included_ledger, ...github.excluded_ledger]; const ids = rows.map(row => String(row?.id ?? row?.pr ?? ''))
  const discovered = github.search_ledger.flatMap(row => row.candidateIds ?? []).map(String)
  return github.search_ledger.every(row => row.status === 'complete' && Array.isArray(row.candidateIds) && new Set(row.candidateIds.map(String)).size === row.candidateIds.length)
    && new Set(ids).size === ids.length && new Set(discovered).size === new Set(ids).size && discovered.every(id => ids.includes(id)) && ids.every(id => discovered.includes(id))
}
export const githubPartitionValid = github => {
  if (!githubRows(github)) return false
  const keys = github.search_ledger.map(row => row?.key)
  return keys.length > 0 && new Set(keys).size === keys.length && keys.every(key => typeof key === 'string')
    && (github.search_ledger.every(row => Array.isArray(row.candidateIds)) ? catalogPartition(github) : legacyPartition(github))
    && github.included_ledger.every(row => (row.fetch_status === 'complete' || (row.fetchStatus?.metadataDigest && row.fetchStatus?.diffDigest)))
    && github.excluded_ledger.every(row => EXCLUSIONS.has(row?.disposition))
}

export const createInputLock = ({ verifyFrozenFile, verifyGithubPartition, scanAnswerSets }) => {
  if (![verifyFrozenFile, verifyGithubPartition, scanAnswerSets].every(fn => typeof fn === 'function')) throw new Error('INPUT_LOCK: trusted verifier boundaries are required')
  const validate = async lock => {
    const failures = []
    const verifiedFigmaDigests = []
    if (typeof lock?.frozen_root !== 'string' || !lock.frozen_root.startsWith('/')) failures.push('frozen root is required')
    if (typeof lock?.case_id !== 'string' || !['cutoff_clean', 'design_shadow'].includes(lock?.lane)) failures.push('case and lane are required')
    for (const name of FAMILIES) {
      const family = lock?.families?.[name]
      if ((!frozen(family) && !justified(family)) || !designRule(lock, name, family)) { failures.push(`invalid family ${name}`); continue }
      if (justified(family)) continue
      for (const file of family.files) {
        const verified = validFile(file) ? await verifyFrozenFile({ root: lock.frozen_root, ...file }) : null
        if (verified?.ok !== true || verified.contained !== true || verified.root !== lock.frozen_root || verified.path !== file?.path || verified.sha256 !== file?.sha256) failures.push(`untrusted file ${name}`)
        else if (name === 'figma') verifiedFigmaDigests.push(verified.sha256)
      }
    }
    const githubReceipt = await verifyGithubPartition({ root: lock?.frozen_root, github: lock?.github })
    if (!githubPartitionValid(lock?.github) || githubReceipt?.ok !== true || githubReceipt.root !== lock?.frozen_root) failures.push('GitHub partition is incomplete')
    const figmaRequired = lock?.lane === 'design_shadow' && lock?.case_id !== 'BCFR-4963'
    const labelsValid = Array.isArray(lock?.labels) && lock.labels.includes(lock?.lane)
    const figmaDigests = lock?.figma?.digests
    if (!labelsValid || !Array.isArray(figmaDigests) || (figmaRequired && figmaDigests.length === 0) || figmaDigests.some(value => !sha(value) || !verifiedFigmaDigests.includes(value))) failures.push('design provenance is invalid')
    const scanned = await scanAnswerSets({ root: lock?.frozen_root })
    if (scanned?.ok !== true || scanned.root !== lock?.frozen_root || scanned.answer_sets_present !== false) failures.push('answer-set scanner rejected frozen root')
    if (Object.keys(lock?.families ?? {}).some(name => !FAMILIES.includes(name))) failures.push('unknown frozen evidence family')
    return immutable({ ok: failures.length === 0, failures })
  }
  return Object.freeze({ validate })
}
