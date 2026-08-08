import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { isMainModule } from '../../../../../lib/isMainModule.mjs'
import { createProcessingWorkflow } from './processingWorkflow.mjs'
import { createRunId } from './processingManifest.mjs'
import { createJourneyJournal, journeyDigest } from '../../../../../tools/knowledge-dashboard/lib/journeyJournal.mjs'
import { readReviewStateSnapshot, validateReviewStateSnapshot } from '../../../../../tools/knowledge-dashboard/lib/reviewStateSnapshot.mjs'
import { writeDurableAtomic } from './durableWrite.mjs'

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

export const createProcessingProjection = ({ stateRoot }) => {
  const projectionPath = `${stateRoot}/review-state/current.json`
  const journal = createJourneyJournal(`${stateRoot}/journal`)
  const readReviewState = async () => {
    const projection = await readReviewStateSnapshot(projectionPath)
    const actualDigest = journeyDigest(await journal.read())
    if (projection.journal_digest !== actualDigest) throw new Error('Review-state projection is stale relative to the authoritative journal')
    return { ...projection, journal_digest: actualDigest }
  }
  const project = ({ projection, events, inputManifest }) => {
    const completed = new Map(events.filter(event => event.type === 'processing.completed')
      .map(event => [`${event.artifact_id}\u0000${event.artifact_digest}`, event]))
    const selected = new Set(inputManifest.inputs.map(input => `${input.artifact_id}\u0000${input.artifact_digest}`))
    const preparedBoundary = Array.from({ length: events.length + 1 }, (_, index) => index)
      .find(index => journeyDigest(events.slice(0, index)) === inputManifest.journal_digest)
    const recoverableJournal = preparedBoundary !== undefined && events.slice(preparedBoundary).every(event => {
      const key = `${event.artifact_id}\u0000${event.artifact_digest}`
      return event.type === 'processing.completed' && selected.has(key)
        && event.event_id === `processing:${inputManifest.batch_key}:${event.artifact_id}`
    })
    const records = projection.records.map(record => {
      const key = `${record.artifact_id}\u0000${record.artifact_digest}`
      const event = selected.has(key) ? completed.get(key) : null
      return event ? { ...record, projected_status: 'processed', latest_event_id: event.event_id,
        latest_action: event.type, actor: event.actor, updated_at: event.created_at, evidence_refs: event.evidence_refs ?? [] } : record
    })
    return { completed_keys: [...completed.keys()].filter(key => selected.has(key)), recoverable_journal: recoverableJournal,
      review_state: { ...projection, journal_digest: journeyDigest(events), records } }
  }
  const inspectProjection = async ({ inputManifest }) => project({
    projection: await readReviewStateSnapshot(projectionPath), events: await journal.read(), inputManifest,
  })
  const updateProjection = input => journal.transact(async ({ read }) => {
    const inspected = project({
      projection: await readReviewStateSnapshot(projectionPath), events: await read(), inputManifest: input.inputManifest,
    })
    if (!inspected.recoverable_journal) throw new Error('Authoritative journal changed after processing prepare')
    const reviewState = validateReviewStateSnapshot(inspected.review_state)
    await writeDurableAtomic(projectionPath, `${JSON.stringify(reviewState, null, 2)}\n`)
    return { ...inspected, review_state: reviewState }
  })
  return Object.freeze({ readReviewState, inspectProjection, updateProjection })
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
    const workflow = createProcessingWorkflow({ stateRoot, knowledgeRoot, ...createProcessingProjection({ stateRoot }) })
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
