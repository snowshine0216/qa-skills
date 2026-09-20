import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { overlayAcceptedApplicability } from './overlay.mjs'
import { decisionsPath } from './roundPaths.mjs'
import { spineCoverageAttemptPath } from '../spineEvidence/spineCoverageAttempt.mjs'

export function coverageSpinePath(runDir) {
  const receipt = loadJsonIfPresent(join(runDir, 'context', 'spine_coverage_receipt.json'), null)
  const attempt = spineCoverageAttemptPath(runDir)
  if (receipt?.status === 'pending_clarification' && existsSync(attempt)) return attempt
  return join(runDir, 'coverage_spine.json')
}

export function loadJsonIfPresent(path, fallback = {}) {
  if (!existsSync(path)) return fallback
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return fallback
  }
}

export function loadClarificationDecisions(runDir) {
  return loadJsonIfPresent(decisionsPath(runDir), {})
}

function readableSpine(path) {
  if (!existsSync(path)) return { ok: false, value: null }
  try {
    return { ok: true, value: JSON.parse(readFileSync(path, 'utf8')) }
  } catch {
    return { ok: false, value: null }
  }
}

export async function overlayLiveSpine(runDir, decisions, fallbackSpine = {}) {
  const path = coverageSpinePath(runDir)
  const loaded = readableSpine(path)
  if (existsSync(path) && !loaded.ok) return fallbackSpine
  const current = loaded.ok ? loaded.value : fallbackSpine
  const next = overlayAcceptedApplicability(current, decisions)
  await writeJsonAtomic(path, next)
  return next
}
