// I/O CLI: print the task.json generator stamp for run.sh's post-2.5 branch.
// Unknown/missing stamp → empty stdout (comprehensive). A failed read throws.
import { readFileSync } from 'node:fs'
import { isMainModule } from '../../../../../lib/isMainModule.mjs'
import { readGeneratorStamp } from './generatorEnv.mjs'

export function printTaskGeneratorStamp(taskPath) {
  const task = JSON.parse(readFileSync(taskPath, 'utf8'))
  return readGeneratorStamp(task) ?? ''
}

if (isMainModule(import.meta.url)) {
  const taskPath = process.argv[2]
  if (!taskPath) {
    console.error('Usage: node printTaskGeneratorStamp.mjs <task.json>')
    process.exit(1)
  }
  process.stdout.write(printTaskGeneratorStamp(taskPath))
}
