// Pure argv parsing for `hand --run <dir> [--include-cleared]` and `hand-resume --run <dir> [--finalize]`.
// --include-cleared (#1263, owner decision A): `hand` also checks earlier calls a CI pass cleared
// whose spec did not change (hand/select.mjs splitCleared).
import { parseResumeArgs } from './args.mjs'

export const HAND_USAGE = 'run.sh hand --run <run folder> [--include-cleared]'
export const HAND_RESUME_USAGE = 'run.sh hand-resume --run <run folder> [--finalize]'

const INCLUDE_CLEARED = '--include-cleared'

/** @returns {{ ok: true, args: { run, includeCleared } } | { ok: false, errors: string[] }} */
export const parseHandArgs = (argv) => {
  const parsed = parseResumeArgs(argv.filter((a) => a !== INCLUDE_CLEARED))
  if (!parsed.ok) return parsed
  if (parsed.args.finalize) return { ok: false, errors: ['unknown argument --finalize (hand-resume takes it)'] }
  return { ok: true, args: { run: parsed.args.run, includeCleared: argv.includes(INCLUDE_CLEARED) } }
}

/** @returns {{ ok: true, args: { run, finalize } } | { ok: false, errors: string[] }} */
export const parseHandResumeArgs = (argv) => parseResumeArgs(argv)
