import { unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { fileExists, readJson, writeJson } from '../../../../../lib/json-io.mjs'
import { LIVE_ALWAYS_RECAPTURE_FAMILIES } from './evidenceRedispatchPolicy.mjs'

export function refineRecaptureSidecarPath(runDir, featureId) {
  return join(runDir, `refine_recapture_${featureId}.json`)
}

export function refineHandshakePath(runDir, featureId, sourceFamily) {
  return join(runDir, `refine_${sourceFamily}_${featureId}_output.md`)
}

export async function readRefineRecaptureRound(runDir, featureId) {
  return readJson(refineRecaptureSidecarPath(runDir, featureId), null)
}

export async function writeRefineRecaptureRound(runDir, featureId, round) {
  await writeJson(refineRecaptureSidecarPath(runDir, featureId), round)
}

export function isRecaptureRoundComplete(round) {
  return Boolean(round && round.complete === true)
}

export function initialRecaptureRound(ts, families) {
  return {
    ts,
    families: Object.fromEntries(families.map((family) => [family, 'pending'])),
    complete: false,
  }
}

export function withFamilyOk(round, family, selected) {
  const families = { ...round.families, [family]: 'ok' }
  return { ...round, families, complete: selected.every((item) => families[item] === 'ok') }
}

async function unlinkIfExists(path) {
  if (!(await fileExists(path))) return
  await unlink(path)
}

export async function clearRefineHandshakes(runDir, featureId, families = LIVE_ALWAYS_RECAPTURE_FAMILIES) {
  for (const family of families) {
    await unlinkIfExists(refineHandshakePath(runDir, featureId, family))
  }
}

export async function clearRefineRecaptureRound(runDir, featureId, families = LIVE_ALWAYS_RECAPTURE_FAMILIES) {
  await unlinkIfExists(refineRecaptureSidecarPath(runDir, featureId))
  await clearRefineHandshakes(runDir, featureId, families)
}
