import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { isMainModule } from '../../../../../lib/isMainModule.mjs'
import { createProcessingWorkflow } from './processingWorkflow.mjs'
import { contentDigest, createRunId } from './processingManifest.mjs'

const usage = () => console.log('Usage: process-approved --state-root <dir> --knowledge-root <dir> --repo-root <dir> --processor-fixture <json> [--run-id <id>] [--processor-id <id>]')
const argumentsFor = argv => argv.reduce((result, value, index) => value.startsWith('--')
  ? { ...result, [value]: argv[index + 1] && !argv[index + 1].startsWith('--') ? argv[index + 1] : null }
  : result, {})
const required = (args, name) => {
  if (!args[name]) throw Object.assign(new Error(`${name} is required`), { exitCode: 1 })
  return args[name]
}
const fixtureProcessor = async path => {
  const fixture = JSON.parse(await readFile(path, 'utf8'))
  if (!Array.isArray(fixture.outputs)) throw new Error('Processor fixture requires outputs')
  return async () => fixture.outputs
}

export async function main(argv) {
  if (argv.includes('--help') || argv.includes('-h')) { usage(); return 0 }
  try {
    const args = argumentsFor(argv)
    const stateRoot = resolve(required(args, '--state-root'))
    const knowledgeRoot = resolve(required(args, '--knowledge-root'))
    const repoRoot = resolve(required(args, '--repo-root'))
    const fixturePath = resolve(required(args, '--processor-fixture'))
    const readReviewState = async () => {
      const bytes = await readFile(`${stateRoot}/review-state/current.json`, 'utf8')
      return { ...JSON.parse(bytes), journal_digest: contentDigest(bytes) }
    }
    const result = await createProcessingWorkflow({
      stateRoot, knowledgeRoot, readReviewState, llm: await fixtureProcessor(fixturePath),
    }).run({ repoRoot, processorId: args['--processor-id'] ?? 'process-approved-cli', runId: args['--run-id'] ?? createRunId() })
    console.log(JSON.stringify(result))
    return 0
  } catch (error) {
    console.error(error.message)
    return error.exitCode ?? 3
  }
}

if (isMainModule(import.meta.url)) main(process.argv.slice(2)).then(code => process.exit(code))
