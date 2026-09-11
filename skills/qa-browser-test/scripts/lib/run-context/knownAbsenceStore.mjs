import { join } from 'node:path'
import { nowIso, readJsonOrFailure, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { CONTEXT_FIELDS, contextFingerprint } from '../scenario-execution/provenAbsenceContext.mjs'

export const KNOWN_ABSENCE_SCHEMA_VERSION = 1

const emptyRegistry = () => ({
  schema_version: KNOWN_ABSENCE_SCHEMA_VERSION,
  absences: [],
})

function isRegistry(value) {
  return value?.schema_version === KNOWN_ABSENCE_SCHEMA_VERSION
    && Array.isArray(value.absences)
}

function normalizeContext(context) {
  if (!context || typeof context !== 'object') return undefined
  return Object.fromEntries(CONTEXT_FIELDS.map((field) => [field, context[field] ?? null]))
}

function proofIdentity(proof) {
  return JSON.stringify([proof?.key ?? null, contextFingerprint(proof?.context)])
}

function normalizeProof(proof) {
  if (!proof?.key || !proof?.error_code || !proof?.proving_unit || !proof?.evidence?.result_path) {
    throw new Error('recordKnownAbsence: proof requires key, error_code, proving_unit, and evidence.result_path')
  }
  const normalized = {
    key: proof.key,
    error_code: proof.error_code,
    proving_unit: proof.proving_unit,
    evidence: {
      result_path: proof.evidence.result_path,
      screenshot: proof.evidence.screenshot ?? null,
    },
    recorded_at: proof.recorded_at ?? nowIso(),
  }
  const context = normalizeContext(proof.context)
  return context ? { ...normalized, context } : normalized
}

export async function readKnownAbsences(runDir) {
  const { value } = await readJsonOrFailure(join(runDir, 'known_absences.json'), null)
  return isRegistry(value) ? value : emptyRegistry()
}

export async function recordKnownAbsence(runDir, proof) {
  const registry = await readKnownAbsences(runDir)
  if (registry.absences.some((entry) => proofIdentity(entry) === proofIdentity(proof))) return registry

  const next = {
    schema_version: KNOWN_ABSENCE_SCHEMA_VERSION,
    absences: [...registry.absences, normalizeProof(proof)],
  }
  await writeJsonAtomic(join(runDir, 'known_absences.json'), next)
  return next
}
