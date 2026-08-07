import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { isMainModule } from '../../../../../lib/isMainModule.mjs'
import { createProcessingWorkflow } from './processingWorkflow.mjs'
import { contentDigest, createRunId } from './processingManifest.mjs'

const usage = () => console.log(`Usage:
  process-approved prepare --state-root <dir> --knowledge-root <dir> --repo-root <dir> [--run-id <id>]
  process-approved apply --state-root <dir> --knowledge-root <dir> --repo-root <dir> --run-id <id> --processor-output <json>
  process-approved resume --state-root <dir> --knowledge-root <dir> --repo-root <dir> --run-id <id> [--processor-output <json>]

Exit codes: 0 completed/prepared; 1 invalid usage; 3 invalid processor output or durable processing failure.`)
const argumentsFor = argv => argv.slice(1).reduce((result, value, index, rest) => value.startsWith('--')
  ? { ...result, [value]: rest[index + 1] && !rest[index + 1].startsWith('--') ? rest[index + 1] : null }
  : result, {})
const required = (args, name) => {
  if (!args[name]) throw Object.assign(new Error(`${name} is required`), { exitCode: 1 })
  return args[name]
}
const readOutput = async (args, requiredOutput) => {
  const path = args['--processor-output'] ?? args['--processor-fixture']
  if (!path && requiredOutput) throw Object.assign(new Error('--processor-output is required'), { exitCode: 1 })
  if (!path) return undefined
  const value = JSON.parse(await readFile(resolve(path), 'utf8'))
  return value.schema_version ? value : { schema_version: 1, outputs: value.outputs }
}

export async function main(argv) {
  if (!argv.length || argv.includes('--help') || argv.includes('-h')) { usage(); return argv.length ? 0 : 1 }
  try {
    const operation = argv[0]
    if (!['prepare', 'apply', 'resume'].includes(operation)) throw Object.assign(new Error(`unknown process-approved operation ${operation}`), { exitCode: 1 })
    const args = argumentsFor(argv)
    const stateRoot = resolve(required(args, '--state-root'))
    const knowledgeRoot = resolve(required(args, '--knowledge-root'))
    const repoRoot = resolve(required(args, '--repo-root'))
    const runId = args['--run-id'] ?? (operation === 'prepare' ? createRunId() : required(args, '--run-id'))
    const readReviewState = async () => {
      const bytes = await readFile(`${stateRoot}/review-state/current.json`, 'utf8')
      return { ...JSON.parse(bytes), journal_digest: contentDigest(bytes) }
    }
    const workflow = createProcessingWorkflow({ stateRoot, knowledgeRoot, readReviewState })
    const shared = { repoRoot, processorId: args['--processor-id'] ?? 'process-approved-cli', runId }
    const result = operation === 'prepare'
      ? await workflow.prepare(shared)
      : await workflow.apply({ ...shared, processorOutput: await readOutput(args, operation === 'apply') })
    console.log(JSON.stringify(result))
    return 0
  } catch (error) {
    console.error(error.message)
    return error.exitCode ?? 3
  }
}

if (isMainModule(import.meta.url)) main(process.argv.slice(2)).then(code => process.exit(code))
