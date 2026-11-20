// The fix plan `run.sh fix-record --plan` names (SPEC-actions F5), I/O edge: qa-wdio-fix-jobs' work/fix_plan.json,
// read for its spec paths and proposals (fix/compose.mjs planFacts). Unreadable → { error }.
import { readFile } from 'node:fs/promises'
import { planFacts } from './compose.mjs'

export const readPlanFacts = async (path) => {
  try {
    return planFacts(JSON.parse(await readFile(path, 'utf8')))
  } catch (error) {
    return { error: `the fix plan ${path} is unreadable (${error.message.split('\n')[0]})` }
  }
}
