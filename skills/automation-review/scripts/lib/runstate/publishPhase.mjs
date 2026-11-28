// Report finalization keeps the public report at its canonical path in the run folder. The
// `publish` response field remains for existing callers, but no copy is written elsewhere.
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { addErrors, withFields } from './state.mjs'
import { phaseTracer } from './measure.mjs'

const isoNow = (clock) => (clock ?? (() => new Date()))().toISOString().replace(/\.\d{3}Z$/, 'Z')

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

const canonicalReport = async (runDir) => {
  const path = join(runDir, 'report.html')
  const [report, recorded] = await Promise.all([readFile(path), readFile(join(runDir, 'report.sha256'), 'utf8')])
  const actual = sha256(report)
  const expected = recorded.trim().split(/\s+/)[0]
  if (actual !== expected) return { path, sha256: actual, expected, action: 'failed', error: `sha256 mismatch: ${path} (${actual}) does not match report.sha256 (${expected})` }
  return { path, sha256: actual, action: 'canonical' }
}

/**
 * Traced as the `publish` phase: skip (with the reason), or open then close / fail.
 * @param {{ runDir, profile, env, home, clock? }} ctx
 * @returns {Promise<{ run, publish, failed: boolean, error?: string }>}
 *   publish = the record for run.json and the command's JSON line
 */
export const publishRun = async (ctx, run) => {
  const trace = phaseTracer(ctx.runDir, run.runId)
  if (run.dryRun === true) {
    trace('publish', 'skip', isoNow(ctx.clock), 'dry-run')
    const publish = { action: 'skipped', reason: 'dry-run' }
    return { run: withFields(run, { publish }), publish, failed: false }
  }
  trace('publish', 'open', isoNow(ctx.clock))
  const publish = await canonicalReport(ctx.runDir)
  const failed = publish.action === 'failed'
  trace('publish', failed ? 'fail' : 'close', isoNow(ctx.clock), failed ? publish.error : undefined)
  if (!failed) return { run: withFields(run, { publish }), publish, failed: false }
  return { run: withFields(addErrors(run, [`publish: ${publish.error}`]), { publish }), publish, failed: true, error: publish.error }
}

/** The publish fields of a command's JSON line (exit 2 when canonical verification fails). */
export const publishBody = (p) => (p.failed
  ? { exitCode: 2, error: 'PUBLISH_FAILED', message: p.error, publish: p.publish }
  : { publish: p.publish })
