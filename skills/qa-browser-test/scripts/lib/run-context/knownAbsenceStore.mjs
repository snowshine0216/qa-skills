import { join } from 'node:path'
import { nowIso, readJsonOrFailure, writeJsonAtomic } from '../../../../../lib/json-io.mjs'

export const KNOWN_ABSENCE_SCHEMA_VERSION = 1

const emptyRegistry = () => ({
  schema_version: KNOWN_ABSENCE_SCHEMA_VERSION,
  absences: [],
})

function isRegistry(value) {
  return value?.schema_version === KNOWN_ABSENCE_SCHEMA_VERSION
    && Array.isArray(value.absences)
}

function normalizeProof(proof) {
  if (!proof?.key || !proof?.error_code || !proof?.proving_unit || !proof?.evidence?.result_path) {
    throw new Error('recordKnownAbsence: proof requires key, error_code, proving_unit, and evidence.result_path')
  }
  return {
    key: proof.key,
    error_code: proof.error_code,
    proving_unit: proof.proving_unit,
    evidence: {
      result_path: proof.evidence.result_path,
      screenshot: proof.evidence.screenshot ?? null,
    },
    recorded_at: proof.recorded_at ?? nowIso(),
  }
}

export async function readKnownAbsences(runDir) {
  const { value } = await readJsonOrFailure(join(runDir, 'known_absences.json'), null)
  return isRegistry(value) ? value : emptyRegistry()
}

export async function recordKnownAbsence(runDir, proof) {
  const registry = await readKnownAbsences(runDir)
  if (registry.absences.some((entry) => entry?.key === proof?.key)) return registry

  const next = {
    schema_version: KNOWN_ABSENCE_SCHEMA_VERSION,
    absences: [...registry.absences, normalizeProof(proof)],
  }
  await writeJsonAtomic(join(runDir, 'known_absences.json'), next)
  return next
}
