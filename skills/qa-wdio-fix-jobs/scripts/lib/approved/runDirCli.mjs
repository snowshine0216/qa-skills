#!/usr/bin/env node
// `node runDirCli.mjs <verb argv>` (SPEC-verify-areview-cost §4.3 capture 1): prints the run folder an approved-draft
// verb works on, the case's handoff/fix/<slug>/, or nothing. It parses and derives exactly as the verbs do
// (context.mjs parseCaseArgs + lib/qa-review/fixContextIo.mjs, the session case guard included), so stamp.sh never
// guesses. Always exits 0 and writes nothing else: run.sh's stdout is machine-read JSON.
import { readFixContext } from '../../../../../lib/qa-review/fixContextIo.mjs'
import { isMain } from './cli.mjs'
import { parseCaseArgs } from './context.mjs'

const parse = parseCaseArgs('run-dir')

const caseIdOf = (argv) => {
  try {
    return parse(argv).case
  } catch {
    return null
  }
}

/** argv, env → the case's fix folder, or '' when argv is not `--mode approved-draft --case <id>` or the case does not resolve. */
export const caseRunDir = async (argv, env = process.env) => {
  const caseId = caseIdOf(argv)
  if (!caseId) return ''
  const read = await readFixContext({ caseId, env }).catch(() => ({ ok: false }))
  return read.ok ? read.context.fixDir : ''
}

if (isMain(import.meta.url)) {
  process.stdout.write(await caseRunDir(process.argv.slice(2)).catch(() => ''))
}
