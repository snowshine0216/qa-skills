import { lstat, readFile, realpath } from 'node:fs/promises'
import { isAbsolute, relative, resolve, sep } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'

const RECEIPT_SCHEMA = 'qbt-behavioral-clean-baseline-confirmation/v1'
const BASELINE_SCHEMA = 'qbt-behavioral-clean-baseline-evidence/v1'
const REPRODUCTION_SCHEMA = 'qbt-behavioral-reproduction-evidence/v1'
const present = (value) => typeof value === 'string' && value.trim() !== ''
const fingerprint = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/i.test(value)
const stringList = (value) => Array.isArray(value) && value.length > 0 && value.every(present)

const confined = (root, path) => {
  const local = relative(root, path)
  return local !== '' && local !== '..' && !local.startsWith(`..${sep}`) && !isAbsolute(local)
}

async function evidenceFile(runDir, ref) {
  if (!present(ref) || isAbsolute(ref)) return null
  const root = await realpath(resolve(runDir)).catch(() => null)
  if (!root) return null
  const path = resolve(root, ref)
  if (!confined(root, path)) return null
  try {
    const [stat, actual, bytes] = await Promise.all([lstat(path), realpath(path), readFile(path)])
    return stat.isFile() && !stat.isSymbolicLink() && confined(root, actual)
      ? { path, bytes } : null
  } catch { return null }
}

export async function evidenceRefsAvailable(runDir, refs) {
  if (!Array.isArray(refs) || refs.length === 0) return false
  return (await Promise.all(refs.map((ref) => evidenceFile(runDir, ref)))).every(Boolean)
}

const parseJson = (file) => {
  try { return JSON.parse(file.bytes.toString('utf8')) } catch { return null }
}

const identityMatches = (record, finding) => record?.finding_fingerprint === finding.fingerprint
  && finding.sources.some((source) => source.execution.run_id === record.run_id)
  && canonicalLeanJson(record.scope) === canonicalLeanJson(finding.scope)
  && record.oracle_source_ref === finding.oracle.source_ref

const bindingValid = (binding) => present(binding?.evidence_ref)
  && fingerprint(binding?.evidence_sha256)

function baselineValid(record, finding) {
  return record?.schema_version === BASELINE_SCHEMA && record.sequence === 1
    && identityMatches(record, finding) && present(record.reset_recipe)
    && present(record.observed_starting_state)
}

function reproductionValid(record, finding) {
  return record?.schema_version === REPRODUCTION_SCHEMA && record.sequence === 2
    && identityMatches(record, finding) && record.reproduced === true
    && record.expected_behavior === finding.expected_behavior
    && record.observed_behavior === finding.observed_behavior
    && canonicalLeanJson(record.reproduction_steps) === canonicalLeanJson(finding.reproduction_steps)
    && stringList(record.reproduction_steps)
}

export async function confirmationReceiptValid(runDir, finding, decision) {
  if (!fingerprint(decision?.source_sha256)) return false
  const receiptFile = await evidenceFile(runDir, decision.source_ref)
  if (!receiptFile || sha256Bytes(receiptFile.bytes) !== decision.source_sha256) return false
  const receipt = parseJson(receiptFile), baseline = receipt?.baseline, reproduction = receipt?.reproduction
  if (receipt?.schema_version !== RECEIPT_SCHEMA || !identityMatches(receipt, finding)
      || !bindingValid(baseline) || !bindingValid(reproduction)
      || baseline.evidence_ref === reproduction.evidence_ref) return false
  const expectedRefs = [decision.source_ref, baseline.evidence_ref, reproduction.evidence_ref]
  if (canonicalLeanJson(decision.evidence_refs) !== canonicalLeanJson(expectedRefs)) return false
  const [baselineFile, reproductionFile] = await Promise.all([
    evidenceFile(runDir, baseline.evidence_ref), evidenceFile(runDir, reproduction.evidence_ref),
  ])
  if (!baselineFile || !reproductionFile
      || sha256Bytes(baselineFile.bytes) !== baseline.evidence_sha256
      || sha256Bytes(reproductionFile.bytes) !== reproduction.evidence_sha256) return false
  return baselineValid(parseJson(baselineFile), finding)
    && reproductionValid(parseJson(reproductionFile), finding)
}
