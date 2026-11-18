// Publish phase (SPEC-report-render "Versions and publishing"): after a successful render, copy
// report.html to the publish folder (render/publish.mjs) and record run.json `publish`
// { path, sha256, action }. Skipped (recorded with the reason) for --dry-run runs (run.dryRun) and
// profiles with publish.copy false. A checksum mismatch leaves the run rendered, records
// action 'failed' plus a run error, and the caller exits 2.
import { publishCopy } from '../render/publish.mjs'
import { publishDir, skipReason } from '../render/publishTarget.mjs'
import { addErrors, withFields } from './state.mjs'

const recordOf = (out) => (out.ok
  ? { path: out.path, sha256: out.sha256, action: out.action, ...(out.prior ? { prior: out.prior } : {}) }
  : { path: out.path, sha256: out.sha256, expected: out.expected, action: 'failed', error: out.error })

/**
 * @param {{ runDir, profile, env, home }} ctx
 * @returns {Promise<{ run, publish, failed: boolean, error?: string }>}
 *   publish = the record for run.json and the command's JSON line
 */
export const publishRun = async (ctx, run) => {
  const reason = skipReason({ profile: ctx.profile, run })
  if (reason) {
    const publish = { action: 'skipped', reason }
    return { run: withFields(run, { publish }), publish, failed: false }
  }
  const dir = publishDir({ env: ctx.env, profile: ctx.profile, home: ctx.home })
  const out = await publishCopy({ runDir: ctx.runDir, dir, profileId: run.profile, reviewDate: run.reviewDate })
  const publish = recordOf(out)
  if (out.ok) return { run: withFields(run, { publish }), publish, failed: false }
  return { run: withFields(addErrors(run, [`publish: ${out.error}`]), { publish }), publish, failed: true, error: out.error }
}

/** The publish fields of a command's JSON line (exit 2 when the copy failed its checksum). */
export const publishBody = (p) => (p.failed
  ? { exitCode: 2, error: 'PUBLISH_FAILED', message: p.error, publish: p.publish }
  : { publish: p.publish })
