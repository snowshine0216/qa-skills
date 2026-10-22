import { isFingerprint, unitFingerprint } from './unitIdentity.mjs'
import { createHash } from 'node:crypto'
import { mkdir, unlink } from 'node:fs/promises'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { writeFileAtomic } from '../../../../../lib/json-io.mjs'
import { confinedPath } from './validation.mjs'

const failureRef = (unitId, operation = 'capture', fingerprint) => `control/execution-findings-failures/${operation === 'read' ? 'read-' : ''}${fingerprint ?? createHash('sha256').update(unitId ?? 'unknown').digest('hex')}.json`
export async function clearCaptureFailure(runDir, unitId, observationIdentity) {
  const notice = readCaptureFailures(runDir).find((row) => row.operation !== 'read'
    && (row.unit_fingerprint === unitFingerprint(unitId) || row.unit_id === unitId))
  if (notice?.observation_fingerprint && notice.observation_fingerprint !== observationIdentity) return
  try { await unlink(confinedPath(runDir, failureRef(unitId))) }
  catch (error) { if (error.code !== 'ENOENT') throw error }
}
const unreadableNotice = () => ({ code: 'EXECUTION_FINDINGS_FAILURE_NOTICE_UNREADABLE', paused: true,
  unit_id: 'Unavailable', next_action: 'Restore readable failure notices and retry any preserved observations before continuing executors.' })
function readNotice(runDir, name) {
  try {
    const notice = JSON.parse(readFileSync(confinedPath(runDir, `control/execution-findings-failures/${name}`), 'utf8'))
    if (notice?.code !== 'EXECUTION_FINDINGS_CAPTURE_PAUSED' || notice.paused !== true
      || typeof notice.unit_id !== 'string' || !notice.unit_id || notice.attempts !== 3
      || typeof notice.next_action !== 'string' || !notice.next_action) return unreadableNotice()
    const unitId = notice.unit_id === 'Unavailable' ? undefined : notice.unit_id
    if (notice.unit_fingerprint !== undefined && !isFingerprint(notice.unit_fingerprint)
      || notice.observation_fingerprint !== undefined && !isFingerprint(notice.observation_fingerprint)) return unreadableNotice()
    if ((notice.unit_fingerprint || notice.operation === 'read')
      && failureRef(unitId, notice.operation, notice.unit_fingerprint).split('/').at(-1) !== name) return unreadableNotice()
    return notice
  } catch { return unreadableNotice() }
}
export function readCaptureFailures(runDir) {
  try {
    const dir = confinedPath(runDir, 'control/execution-findings-failures')
    return readdirSync(dir).filter((name) => name.endsWith('.json')).map((name) => readNotice(runDir, name))
  } catch (error) { return error.code === 'ENOENT' ? [] : [unreadableNotice()] }
}
export async function clearReadFailures(runDir) {
  for (const notice of readCaptureFailures(runDir).filter((row) => row.operation === 'read')) {
    const unitId = notice.unit_id === 'Unavailable' ? undefined : notice.unit_id
    try { await unlink(confinedPath(runDir, failureRef(unitId, 'read', notice.unit_fingerprint))) }
    catch (error) { if (error.code !== 'ENOENT') throw error }
  }
}
export async function pauseCapture({ runDir, unitId, category, onFailure, now, operation = 'capture', unitIdentity, observationIdentity }) {
  const notice = { code: 'EXECUTION_FINDINGS_CAPTURE_PAUSED', paused: true, unit_id: unitId ?? 'Unavailable',
    ...(isFingerprint(unitIdentity) ? { unit_fingerprint: unitIdentity } : {}),
    ...(isFingerprint(observationIdentity) ? { observation_fingerprint: observationIdentity } : {}),
    observed_at: now, operation, ...(category ? { category } : {}), attempts: 3, next_action: operation === 'read'
      ? 'Restore readable execution findings storage, then retry reading the handoff before selecting work.'
      : 'Restore writable execution findings storage, then retry the preserved observation before continuing this executor.' }
  try {
    const path = confinedPath(runDir, failureRef(unitId, operation, unitIdentity))
    await mkdir(join(path, '..'), { recursive: true })
    await writeFileAtomic(path, JSON.stringify(notice) + '\n', 'utf8', { mode: 0o600 })
  } catch { /* stderr remains visible when even the control directory is unwritable. */ }
  const message = `${notice.code}: ${notice.unit_id}. ${notice.next_action}`
  console.error(message)
  await onFailure?.(notice)
  const error = new Error(message)
  error.code = notice.code
  error.notice = notice
  throw error
}
