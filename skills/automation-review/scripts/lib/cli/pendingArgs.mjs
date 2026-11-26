// Pure argv parsing for `pending --run <run folder>` (#1268, read-only: no --finalize).
import { parseResumeArgs } from './args.mjs'

export const PENDING_USAGE = 'run.sh pending --run <run folder>'

/** @returns {{ ok: true, args: { run } } | { ok: false, errors: string[] }} */
export const parsePendingArgs = (argv) => {
  const parsed = parseResumeArgs(argv)
  if (!parsed.ok) return parsed
  return parsed.args.finalize ? { ok: false, errors: ['unknown argument --finalize'] } : { ok: true, args: { run: parsed.args.run } }
}
