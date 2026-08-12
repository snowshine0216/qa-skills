import { canonicalJson } from '../canonical-json.mjs'
import { buildObservationPrompt } from '../observation-prompt.mjs'
import { sha256 } from '../sha256.mjs'
import { FACTS_RELATIVE, SOURCE_RELATIVE } from './constants.mjs'
import { roots, safeStage1Read } from './io.mjs'

const exactKeys = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key))
const sourcePath = (root, issueKey) => `${root}/gates/stage-1/eyeball/E1/source-records/${issueKey}.json`

export const loadObservationSource = async (sourceManifest, overrides = {}) => {
  const { root } = roots(overrides)
  if (sourceManifest !== `${root}/${SOURCE_RELATIVE}`) throw new Error('REAL_E2_CANONICAL_PATH_REQUIRED')
  const reconciliationBytes = await safeStage1Read(sourceManifest, overrides)
  const reconciliation = JSON.parse(reconciliationBytes)
  const row = reconciliation.records?.find(({ issueKey }) => issueKey === 'BCDA-10700')
  if (!row || reconciliation.records.filter(({ issueKey }) => issueKey === row.issueKey).length !== 1) throw new Error('REAL_E2_SOURCE_MISMATCH')
  const recordFile = sourcePath(root, row.issueKey)
  const recordBytes = await safeStage1Read(recordFile, overrides)
  const record = JSON.parse(recordBytes)
  const { checksum, ...unsigned } = record
  if (record.issueKey !== row.issueKey || record.sourceRevision !== row.sourceRevision || checksum !== sha256(canonicalJson(unsigned))) throw new Error('REAL_E2_SOURCE_MISMATCH')
  const input = record.fields?.sanitizedObservationEvidence
  if (!input) throw new Error('REAL_E2_SOURCE_EVIDENCE_MISSING')
  const factsFile = `${root}/${FACTS_RELATIVE}`
  const factsBytes = await safeStage1Read(factsFile, overrides)
  const facts = JSON.parse(factsBytes)
  if (facts.acceptance?.issueKey !== row.issueKey || facts.stage1SourceManifestSha256 !== sha256(reconciliationBytes) ||
    facts.stage1SourceRecordSha256 !== sha256(recordBytes) || facts.sanitizedObservationEvidenceSha256 !== sha256(canonicalJson(input))) throw new Error('REAL_E2_SOURCE_EVIDENCE_MISSING')
  const prompt = buildObservationPrompt(input)
  if (!exactKeys(input, ['issueKey', 'evidence']) || prompt.sanitizedInput.issueKey !== row.issueKey) throw new Error('REAL_E2_SOURCE_MISMATCH')
  return { reconciliationBytes, recordBytes, factsBytes, record, row, input, prompt, recordFile, factsFile }
}
