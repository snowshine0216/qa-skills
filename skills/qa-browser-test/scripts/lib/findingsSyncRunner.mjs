import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'

const SYNC_FINDINGS_TIMEOUT_MS = 30 * 60 * 1000

function defaultCli() {
  const repoRoot = process.env.QA_STRATEGY_TEST_REPO_ROOT
    ? resolve(process.env.QA_STRATEGY_TEST_REPO_ROOT)
    : process.cwd()
  return resolve(repoRoot, 'bin', 'strategy-test-run')
}

export async function runFindingsSync({ cli = defaultCli(), strategyTestRunDir, repoRoot }) {
  const args = ['sync-findings', strategyTestRunDir, '--repo-root', repoRoot, '--json']
  const result = spawnSync(cli, args, { encoding: 'utf8', timeout: SYNC_FINDINGS_TIMEOUT_MS })
  if (result.error) {
    throw new Error(`SYNC_FINDINGS_SPAWN_ERROR: ${result.error.message} (${cli})`)
  }
  if (result.signal === 'SIGTERM') {
    throw new Error(`SYNC_FINDINGS_TIMEOUT after ${SYNC_FINDINGS_TIMEOUT_MS} ms (${cli} ${args.join(' ')})`)
  }
  if (result.signal) {
    throw new Error(`SYNC_FINDINGS_KILLED: signal ${result.signal} (${cli} ${args.join(' ')})`)
  }
  let payload
  try { payload = JSON.parse(result.stdout.trim()) } catch {
    throw new Error(`SYNC_FINDINGS_BAD_JSON: ${result.stdout || result.stderr}`)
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
