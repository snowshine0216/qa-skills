// Best-effort session stamp for a qa-wdio-author run (stage 2 spec §4.1).
// The run dir is minted in node (resolveRunDir), so the stamp is called here rather than from
// run.sh. A failed stamp returns false and never throws: it must not change the run's result.
import { main as stampMain } from '../../../../../lib/run-receipt/stamp.mjs'

const SKILL = 'qa-wdio-author'

export function stampSession({ runDir, phase, env = process.env, write = stampMain }) {
  if (!runDir) return false
  try {
    return write(['--skill', SKILL, '--run-dir', runDir, '--phase', phase], { env }).code === 0
  } catch {
    return false
  }
}
