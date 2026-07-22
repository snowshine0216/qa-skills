import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { resolveRepoRoot } from '../run-context/repoRoot.mjs'

const SYNC_FINDINGS_TIMEOUT_MS = 30 * 60 * 1000

function defaultCli() {
  return resolve(resolveRepoRoot(), 'bin', 'strategy-test-run')
}

export function runFindingsSync({ cli = defaultCli(), strategyTestRunDir, repoRoot, timeout = SYNC_FINDINGS_TIMEOUT_MS }) {
  const args = ['sync-findings', strategyTestRunDir, '--repo-root', repoRoot, '--json']
  const result = spawnSync(cli, args, { encoding: 'utf8', timeout })
  if (result.error?.code === 'ETIMEDOUT' || result.signal === 'SIGTERM') {
    throw new Error(`SYNC_FINDINGS_TIMEOUT after ${timeout} ms (${cli} ${args.join(' ')})`)
  }
  if (result.error) {
    throw new Error(`SYNC_FINDINGS_SPAWN_ERROR: ${result.error.message} (${cli})`)
  }
  if (result.signal) {
    throw new Error(`SYNC_FINDINGS_KILLED: signal ${result.signal} (${cli} ${args.join(' ')})`)
  }
  let payload
  try { payload = JSON.parse(result.stdout.trim()) } catch {
    const exitInfo = result.status !== null ? ` (exit ${result.status})` : ''
    throw new Error(`SYNC_FINDINGS_BAD_JSON${exitInfo}: ${result.stdout || result.stderr}`)
  }
  if (!payload.ok) {
    return { ok: false, syncedFiles: [], alreadyPromoted: [], error: payload, raw: payload }
  }
  return {
    ok: true,
    syncedFiles: payload.applied_files || [],
    alreadyPromoted: payload.already_promoted || [],
    raw: payload,
  }
}
