// `show --case <caseId>`: the public view of one Case (read-only). The case file holds secrets;
// the view is toPublic (every secret field replaced by { redacted: true }) and every secret value
// copied into text is scrubbed (judgment/scrub.mjs), the same treatment as a judge input.
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { toPublic } from '../../../../../lib/qa-review/index.mjs'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'
import { scrubStrings, secretValues } from '../judgment/scrub.mjs'
import { readCaseFile } from './knownCase.mjs'
import { parseViewArgs, VIEW_USAGE } from './viewArgs.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))

/** Pure: the shareable form of a full Case. */
export const publicCase = (kase) => scrubStrings(toPublic(kase), secretValues(kase))

export const showCommand = async (argv, deps = {}) => {
  const env = deps.env ?? process.env
  const parsed = parseViewArgs('show', argv)
  if (!parsed.ok) return { exitCode: 1, error: 'USAGE', errors: parsed.errors, usage: VIEW_USAGE }
  const found = await readCaseFile(resolveMainRepoRoot({ cwd: HERE, env }), parsed.args.case)
  if (!found.ok) return { exitCode: 1, command: 'show', error: found.error, message: found.message }
  return { exitCode: 0, command: 'show', caseId: found.kase.caseId, runDir: dirname(dirname(found.path)), case: publicCase(found.kase) }
}
