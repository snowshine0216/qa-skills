// Data paths for harness-scorecard. Data always lives at the primary checkout
// (resolveMainRepoRoot; QA_SKILLS_MAIN_ROOT overrides), never in a managed clone.
import { realpathSync } from 'node:fs'
import { join } from 'node:path'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'

export const dataPaths = (mainRoot) => {
  const dir = join(mainRoot, 'output', 'harness-scorecard')
  return Object.freeze({
    root: mainRoot,
    dir,
    store: join(dir, 'ledger.sqlite'),
    corrections: join(dir, 'corrections.jsonl'),
    jiraWrites: join(dir, 'jira-writes.jsonl'),
    receipts: join(dir, 'receipts'),
    extracted: join(dir, 'extracted'),
  })
}

export const resolveDataPaths = ({ cwd = process.cwd(), env = process.env } = {}) =>
  dataPaths(resolveMainRepoRoot({ cwd, env }))

// The preview guard for the Jira write, by path, not by variable: the schedule wrapper sets
// QA_SKILLS_MAIN_ROOT to the real root, so "variable set" can't mean preview. Allowed only when
// root is the git-resolved primary checkout; anything unresolvable is a preview.
export const jiraWriteAllowed = ({ root, cwd = process.cwd(), env = process.env }) => {
  try {
    return realpathSync(root) === realpathSync(resolveMainRepoRoot({ cwd, env: { ...env, QA_SKILLS_MAIN_ROOT: undefined } }))
  } catch {
    return false
  }
}
