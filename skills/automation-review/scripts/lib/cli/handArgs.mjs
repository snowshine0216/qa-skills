// Pure argv parsing for `hand --run <dir>` and `hand-resume --run <dir> [--finalize]`.
import { parseResumeArgs } from './args.mjs'

export const HAND_USAGE = 'run.sh hand --run <run folder>'
export const HAND_RESUME_USAGE = 'run.sh hand-resume --run <run folder> [--finalize]'

/** @returns {{ ok: true, args: { run } } | { ok: false, errors: string[] }} */
export const parseHandArgs = (argv) => {
  const parsed = parseResumeArgs(argv)
  if (!parsed.ok) return parsed
  return parsed.args.finalize ? { ok: false, errors: ['unknown argument --finalize (hand-resume takes it)'] } : { ok: true, args: { run: parsed.args.run } }
}

/** @returns {{ ok: true, args: { run, finalize } } | { ok: false, errors: string[] }} */
export const parseHandResumeArgs = (argv) => parseResumeArgs(argv)
