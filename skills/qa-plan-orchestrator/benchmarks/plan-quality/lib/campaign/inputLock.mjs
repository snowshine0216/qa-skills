import { resolve } from 'node:path'
import { resolveDesignEvidence } from '../../../../scripts/lib/frozenEvidence/designEvidencePolicy.mjs'

const FAMILIES = Object.freeze(['jira', 'github', 'confluence', 'figma', 'wiki_knowledge', 'capability', 'knowledge_pack', 'deep_research', 'supplemental_research', 'xf_knowledge'])
const sha = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value)
const freeze = value => { if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.values(value).forEach(freeze); Object.freeze(value) } return value }
const immutable = value => freeze(structuredClone(value))
const filesFor = family => Array.isArray(family?.files) ? family.files : family?.primary ? [family.primary] : []
const validFile = file => typeof file?.path === 'string' && sha(file.sha256)
const justified = family => family?.status === 'not_applicable' && typeof family.reason === 'string' && family.reason.trim().length >= 8
const frozen = family => family?.status === 'frozen' && filesFor(family).length > 0
const designRule = (lock, name, family, policy) => {
  if (!['confluence', 'figma'].includes(name)) return true
  if (!policy) return false
  if (policy === 'excluded') return justified(family)
  if (policy === 'required') return frozen(family)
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

const laneRows = lock => lock?.schema_version === 2
  ? Object.entries(lock?.cases ?? {}).flatMap(([case_id, record]) => Object.entries(record?.lanes ?? {}).map(([lane, value]) => ({ ...value, case_id, lane, frozen_root: lock.frozen_root })))
  : [lock]
const validateSemanticLane = async ({ lock, verifyFrozenFile, verifyGithubPartition, scanAnswerSets, root, resolvePath }) => {
  const failures = []; const verifiedFigmaDigests = []
  if (typeof root !== 'string') failures.push('frozen root is required')
  let designEvidence
  try { designEvidence = resolveDesignEvidence({ lane: lock?.lane, designEvidence: lock?.design_evidence }) } catch { failures.push('case, lane, and design evidence are required') }
  if (typeof lock?.case_id !== 'string' || typeof lock?.lane !== 'string' || !/^[a-z][a-z0-9_]*$/.test(lock.lane)) failures.push('case and lane are required')
  for (const name of FAMILIES) {
    const family = lock?.families?.[name]
    if ((!frozen(family) && !justified(family)) || !designRule(lock, name, family, designEvidence)) { failures.push(`invalid family ${name}`); continue }
    if (justified(family)) continue
    for (const file of filesFor(family)) {
      const path = validFile(file) ? resolvePath(file.path) : null
      const verified = path ? await verifyFrozenFile({ root, ...file, path }) : null
      if (verified?.ok !== true || verified.contained !== true || verified.root !== root || verified.path !== path || verified.sha256 !== file?.sha256) failures.push(`untrusted file ${name}`)
      else if (name === 'figma') verifiedFigmaDigests.push(verified.sha256)
    }
  }
  const githubReceipt = await verifyGithubPartition({ root, github: lock?.github })
  if (!githubPartitionValid(lock?.github) || githubReceipt?.ok !== true || githubReceipt.root !== root) failures.push('GitHub partition is incomplete')
  const figmaRequired = designEvidence === 'required' || (designEvidence === 'retrospective' && lock?.case_id !== 'BCFR-4963')
  const figmaDigests = lock?.figma?.digests
  if (!Array.isArray(lock?.labels) || !lock.labels.includes(lock?.lane) || !Array.isArray(figmaDigests) || (figmaRequired && figmaDigests.length === 0) || figmaDigests.some(value => !sha(value) || !verifiedFigmaDigests.includes(value))) failures.push('design provenance is invalid')
  const scanned = await scanAnswerSets({ root })
  if (scanned?.ok !== true || scanned.root !== root || scanned.answer_sets_present !== false) failures.push('answer-set scanner rejected frozen root')
  if (Object.keys(lock?.families ?? {}).some(name => !FAMILIES.includes(name))) failures.push('unknown frozen evidence family')
  return failures
}

export const createInputLock = ({ verifyFrozenFile, verifyGithubPartition, scanAnswerSets, verifyPortableCorpus, repositoryRoot, allowLegacyFixture = false }) => {
  if (![verifyFrozenFile, verifyGithubPartition, scanAnswerSets].every(fn => typeof fn === 'function')) throw new Error('INPUT_LOCK: trusted verifier boundaries are required')
  const validate = async lock => {
    if (lock?.schema_version === 2) {
      if (typeof verifyPortableCorpus !== 'function') return immutable({ ok: false, failures: ['schema v2 portable corpus verifier is required'] })
      const checked = await verifyPortableCorpus(lock)
      if (checked?.ok !== true || typeof repositoryRoot !== 'string') return immutable({ ok: false, failures: ['portable corpus validation failed'] })
      const root = resolve(repositoryRoot, lock.frozen_root)
      const failures = (await Promise.all(laneRows(lock).map(row => validateSemanticLane({ lock: row, verifyFrozenFile, verifyGithubPartition, scanAnswerSets, root, resolvePath: path => resolve(repositoryRoot, path) })))).flat()
      return immutable({ ok: failures.length === 0, failures, corpus: checked })
    }
    if (!allowLegacyFixture) return immutable({ ok: false, failures: ['schema v2 lock is required'] })
    const failures = await validateSemanticLane({ lock, verifyFrozenFile, verifyGithubPartition, scanAnswerSets, root: lock?.frozen_root, resolvePath: path => path })
    return immutable({ ok: failures.length === 0, failures })
  }
  return Object.freeze({ validate })
}
