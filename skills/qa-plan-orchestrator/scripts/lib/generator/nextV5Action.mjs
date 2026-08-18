// PURE + CLI: next Dynamic-template-v5 action from task.dynamic_state.
// run.sh uses the CLI to gate review/refactor the same way 4c is gated.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isMainModule } from '../../../../../lib/isMainModule.mjs'
import { nextAction } from '../../../benchmarks/dynamic-template-v5/lib/workflow.mjs'

export function nextV5Action(task = {}) {
  return nextAction(task.dynamic_state).action
}

async function main(argv = process.argv.slice(2)) {
  const [runDir] = argv
  if (!runDir) {
    console.error('Usage: nextV5Action.mjs <RUN_DIR>')
    process.exit(1)
  }
  const task = JSON.parse(await readFile(join(runDir, 'task.json'), 'utf8'))
  process.stdout.write(nextV5Action(task))
}

if (isMainModule(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message)
    process.exit(1)
  })
}
