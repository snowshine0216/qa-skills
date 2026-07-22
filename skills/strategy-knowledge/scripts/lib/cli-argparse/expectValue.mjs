// skills/strategy-knowledge/scripts/lib/cli-argparse/expectValue.mjs
//
// Pure helper: validate that the slot after a CLI flag holds a real value, not
// the next flag. Skill-wide convention per ADR-0005.
//
// Why not node:util.parseArgs (Node 22 stdlib)? Operator-facing error-message
// consistency — see docs/adr/0005-cli-argparse-convention-for-strategy-knowledge.md.
//
// Edge case: a value that starts with "--" is rejected (treated as a stolen
// next-flag). No flag in this skill legitimately accepts such a value.

export class RequiredValueError extends Error {
  constructor(flag, got) {
    super(got === undefined
      ? `Error: ${flag} requires a value`
      : `Error: ${flag} requires a value (got '${got}')`)
    this.flag = flag
    this.exitCode = 2
  }
}

export function expectValue(args, i, flag) {
  const next = args[i + 1]
  if (next === undefined) throw new RequiredValueError(flag, undefined)
  if (next === '') throw new RequiredValueError(flag, '')
  if (next.startsWith('--')) throw new RequiredValueError(flag, next)
  return { value: next, nextIndex: i + 1 }
}
