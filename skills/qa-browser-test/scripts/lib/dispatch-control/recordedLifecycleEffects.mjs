import { screenshotHopPaths } from '../unit-commit/screenshotHop.mjs'
import { resolveSessionOwnerInput } from '../browser-session/sessionOwnerDir.mjs'

export async function verifySessionClosed(record, close, sessionOwnerDir) {
  if (!record.session) return
  const result = await close({
    session: record.session, sessionOwnerDir: record.session_owner_dir ?? sessionOwnerDir,
  })
  if (result.ok && result.gone) return
  const error = new Error(`SESSION_NOT_GONE: ${record.session} must be verified gone before retry`)
  error.code = 'SESSION_NOT_GONE'
  error.session = record.session
  throw error
}

export async function appendStalledAttempt(runDir, record, observedAt, append) {
  const scenario = record.unit_kind === 'scenario'
  const auxiliary = record.unit_kind === 'auxiliary'
  await append(runDir, {
    kind: scenario ? 'scenario_attempt_stalled' : 'object_attempt_stalled',
    stage: scenario || auxiliary ? 'execution' : 'object_creation', id: record.unit_id,
    [scenario ? 'scenario_id' : 'object_name']: record.unit_id,
    attempt: record.generation, timestamp: observedAt,
    ...(auxiliary ? { unit_kind: 'auxiliary' }
      : record.unit_kind === 'standalone' ? { unit_kind: 'standalone_file' } : {}),
  })
}

export async function cleanRecordedStaging({
  runDir, record, sessionOwnerDir, clearScreenshots,
}) {
  if (record.unit_kind === 'standalone') return
  const kind = record.unit_kind === 'scenario' ? 'scenario'
    : record.unit_kind === 'auxiliary' ? 'auxiliary' : 'object'
  const owner = record.session_owner_dir
    ?? resolveSessionOwnerInput(sessionOwnerDir, 'stalled attempt cleanup')
  const { writeDir } = screenshotHopPaths({
    sessionOwnerDir: owner, runDir, kind, unitId: record.unit_id,
  })
  await clearScreenshots({ writeDir })
}
