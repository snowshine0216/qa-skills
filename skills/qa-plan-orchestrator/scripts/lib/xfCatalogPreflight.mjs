// I/O edge helper: spawn `node cmd-reindex.mjs <knowledgeDir>` synchronously
// with a hard timeout. Returns ok=true / ok=false with safe excerpts. Pure
// inputs (paths, timeoutMs) → object return; never throws to the caller.

import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'

const STDERR_EXCERPT_MAX = 2_000
const STDOUT_EXCERPT_MAX = 2_000

/**
 * @param {{ knowledgeDir: string, repoRoot: string, timeoutMs?: number }} opts
 * @returns {Promise<
 *   | { ok: true, command: string, exitCode: number, stdoutExcerpt: string }
 *   | { ok: false, command: string, exitCode: number|null, stderrExcerpt: string, stdoutExcerpt: string }
 * >}
 */
export async function reindexXfCatalog({ knowledgeDir, repoRoot, timeoutMs = 60_000 }) {
  const scriptPath = resolve(repoRoot, 'skills/strategy-knowledge/scripts/lib/cmd-reindex.mjs')
  const command = `node ${scriptPath} ${knowledgeDir}`
  const r = spawnSync(process.execPath, [scriptPath, knowledgeDir], {
    cwd: repoRoot,
    encoding: 'utf8',
    timeout: timeoutMs,
  })
  const stderrExcerpt = String(r.stderr || '').slice(0, STDERR_EXCERPT_MAX)
  const stdoutExcerpt = String(r.stdout || '').slice(0, STDOUT_EXCERPT_MAX)
  if (r.error || r.status !== 0 || r.signal) {
    const exitCode = r.status ?? null
    return { ok: false, command, exitCode, stderrExcerpt, stdoutExcerpt }
  }
  return { ok: true, command, exitCode: 0, stdoutExcerpt }
}
