import { confirmInputs } from '../../../lib/inputs/confirmInputs.mjs'
import { parseArgs } from '../../../lib/cli/parseArgs.mjs'
import { loadAuthorConfig } from '../../../lib/cli/loadConfig.mjs'
import { defaultTask } from '../../../lib/pipeline/runState.mjs'

const request = JSON.parse(process.argv[2])
const parsed = parseArgs(request.argv, loadAuthorConfig())
const result = await confirmInputs({ ...request, parsed,
  task: request.task ?? defaultTask(request.feature, parsed) })
console.log(JSON.stringify(result))
