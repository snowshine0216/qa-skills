import { readFileSync } from 'node:fs'
import { createEvidenceStore } from '../../../../../../../lib/q4-workflow/evidence/store.mjs'
import { runLibraryConfirmation } from '../../../../lib/domains/library/workflow.mjs'

const [inputPath, root, captures, crash] = process.argv.slice(2)
const bundle = JSON.parse(readFileSync(inputPath, 'utf8'))
const store = createEvidenceStore({ fixtureRoot: root })
const observedStore = { ...store, append: async request => {
  const saved = await store.append(request)
  if (crash === 'after-repro' && request.sourceKey.endsWith(':check/repro')) process.kill(process.pid, 'SIGKILL')
  return saved
} }
const result = await runLibraryConfirmation(bundle, { store: observedStore, root: captures })
process.stdout.write(JSON.stringify(result) + '\n')
process.exitCode = result.exitCode
