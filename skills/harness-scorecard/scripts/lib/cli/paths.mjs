// Data paths for harness-scorecard. Data always lives at the primary checkout
// (resolveMainRepoRoot; QA_SKILLS_MAIN_ROOT overrides), never in a managed clone.
import { join } from 'node:path'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'

export const dataPaths = (mainRoot) => {
  const dir = join(mainRoot, 'output', 'harness-scorecard')
  return Object.freeze({
    root: mainRoot,
    dir,
    store: join(dir, 'ledger.sqlite'),
    corrections: join(dir, 'corrections.jsonl'),
    receipts: join(dir, 'receipts'),
    extracted: join(dir, 'extracted'),
  })
}

export const resolveDataPaths = ({ cwd = process.cwd(), env = process.env } = {}) =>
  dataPaths(resolveMainRepoRoot({ cwd, env }))
