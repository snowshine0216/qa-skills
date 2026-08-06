// Round-local Phase 5a seed state: digest + hydrated notes SHA + schema version.
// Stored beside the immutable seed pair (not in generic reviewRoundPaths).
import { mkdir, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { writeFileAtomic } from '../../../../../lib/json-io.mjs'
import { PHASE5A_REVIEW_SEED_SCHEMA_VERSION } from './phase5aReviewSeedConstants.mjs'

export function resolvePhase5aRoundStatePath({ runDir, round }) {
  return join(runDir, 'seeds', `phase5a_review_r${round}.state.json`)
}

export async function readPhase5aRoundState({ runDir, round }) {
  const path = resolvePhase5aRoundStatePath({ runDir, round })
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch (error) {
    if (error?.code === 'ENOENT') return null
    throw error
  }
}

export async function writePhase5aRoundState({
  runDir,
  round,
  seedDigest,
  hydratedReviewNotesSha256,
  seedSchemaVersion = PHASE5A_REVIEW_SEED_SCHEMA_VERSION,
}) {
  const path = resolvePhase5aRoundStatePath({ runDir, round })
  await mkdir(dirname(path), { recursive: true })
  const payload = {
    seed_digest: seedDigest,
    hydrated_review_notes_sha256: hydratedReviewNotesSha256,
    seed_schema_version: seedSchemaVersion,
  }
  await writeFileAtomic(path, `${JSON.stringify(payload, null, 2)}\n`)
  return payload
}
