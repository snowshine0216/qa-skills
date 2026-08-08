import { mkdir, readFile, stat } from 'node:fs/promises'
import { join, relative, resolve } from 'node:path'
import { createProcessMutex } from '../../../../../lib/processMutex.mjs'
import { parse, serialize } from '../article-schema/articleFrontmatter.mjs'
import {
  createProcessingManifest, createProposedOutputManifest, validateProcessingManifest,
  validateProposedOutputManifest, verifyStagingInput, contentDigest,
} from './processingManifest.mjs'
import { writeDurableAtomic } from './durableWrite.mjs'
import { createProcessingJournal } from './processingJournal.mjs'

const workflowId = 'approved-knowledge-v1'
const runDirectory = (stateRoot, runId) => join(stateRoot, 'processing-runs', runId)
const json = value => `${JSON.stringify(value, null, 2)}\n`
const confined = (root, path) => {
  const target = resolve(root, path)
  if (relative(resolve(root), target).startsWith('..')) throw new Error('path escapes its confined root')
  return target
}
const publish = content => {
  const { frontmatter, body } = parse(content)
  if (!frontmatter) throw new Error('output article requires frontmatter')
  return serialize({ ...frontmatter, status: 'published' }, body)
}
const existing = async path => {
  try { await stat(path); return readFile(path, 'utf8') } catch (error) { if (error.code === 'ENOENT') return null; throw error }
}
const outputPayload = value => {
  if (value?.schema_version !== 1 || !Array.isArray(value.outputs)) throw new Error('processor output schema is invalid')
  return value.outputs
}
const reservationRoot = stateRoot => join(stateRoot, 'processing-batches')

export function createProcessingWorkflow({ stateRoot, knowledgeRoot, readReviewState,
  inspectProjection = async ({ inputManifest }) => { const reviewState = await readReviewState(); return { review_state: reviewState, completed_keys: [], recoverable_journal: reviewState.journal_digest === inputManifest.journal_digest } },
  updateProjection = async () => {}, llm, now = () => new Date().toISOString(), hooks = {}, mutexOptions = {}, durableWrite = writeDurableAtomic }) {
  const journal = createProcessingJournal({ stateRoot, now })
  const mutex = createProcessMutex(stateRoot, 'approved-knowledge-processor', { now, operationType: 'knowledge.process-approved', busyLabel: 'Approved knowledge processor', ...mutexOptions })
  const write = (path, content, label) => durableWrite(path, content, { hooks, label })
  const inputPath = directory => join(directory, 'input-manifest.json')
  const outputPath = directory => join(directory, 'proposed-output-manifest.json')
  const reservationPath = batchKey => join(reservationRoot(stateRoot), `${batchKey.slice(7)}.json`)
  const runReservationPath = directory => join(directory, 'batch-reservation.json')
  const readJson = async path => existing(path).then(value => value === null ? null : JSON.parse(value))
  const reserveBatch = async ({ directory, manifest, runId, processorId }) => {
    const path = reservationPath(manifest.batch_key)
    const current = await readJson(path)
    if (current && current.run_id !== runId) throw new Error(`Batch is reserved by run ${current.run_id}`)
    const record = current ?? { schema_version: 1, batch_key: manifest.batch_key, run_id: runId, processor_id: processorId, state: 'prepared', journal_digest: manifest.journal_digest, inputs: manifest.inputs, created_at: now() }
    if (!current) await write(path, json(record), 'batch-reservation')
    await write(runReservationPath(directory), json(record), 'run-batch-reservation')
    return record
  }
  const ownedReservation = async ({ directory, manifest, runId }) => {
    const record = await readJson(reservationPath(manifest.batch_key))
    if (!record || record.run_id !== runId) throw new Error('Processing batch reservation is missing or owned by another run')
    const pointer = await readJson(runReservationPath(directory))
    if (!pointer || pointer.batch_key !== record.batch_key || pointer.run_id !== runId) throw new Error('Run batch reservation is invalid')
    return record
  }
  const ensureInput = async directory => {
    const current = await existing(inputPath(directory))
    if (current) return validateProcessingManifest(JSON.parse(current))
    const reviewState = await readReviewState()
    const manifest = createProcessingManifest({ reviewState, journalDigest: reviewState.journal_digest ?? 'sha256:unknown', workflowId })
    await write(inputPath(directory), json(manifest), 'input-manifest')
    return manifest
  }
  const loadInput = async directory => {
    const current = await existing(inputPath(directory))
    if (current === null) throw new Error('processing run is not prepared')
    return validateProcessingManifest(JSON.parse(current))
  }
  const verifyInputs = async manifest => Promise.all(manifest.inputs.map(async input => verifyStagingInput(input, await readFile(confined(knowledgeRoot, input.source_path)))))
  const ensureOutput = async ({ directory, inputManifest, processorOutput }) => {
    const current = await existing(outputPath(directory))
    if (current) return validateProposedOutputManifest(JSON.parse(current), inputManifest)
    const outputs = await Promise.all(outputPayload(processorOutput).map(async output => {
      const content = publish(output.content)
      const prior = await existing(confined(knowledgeRoot, output.path))
      return { ...output, content, expected_prior_digest: prior === null ? null : contentDigest(prior) }
    }))
    const manifest = createProposedOutputManifest({ inputManifest, outputs })
    await write(outputPath(directory), json(manifest), 'proposed-output-manifest')
    return manifest
  }
  const materialize = async manifest => {
    for (const output of manifest.outputs) {
      const target = confined(knowledgeRoot, output.path)
      const present = await existing(target)
      const presentDigest = present === null ? null : contentDigest(present)
      if (presentDigest === output.digest) continue
      if (presentDigest !== output.expected_prior_digest) throw new Error(`output target differs for ${output.path}`)
      await hooks.beforeOutputWrite?.({ output, target })
      const fenced = await existing(target)
      if ((fenced === null ? null : contentDigest(fenced)) !== output.expected_prior_digest) throw new Error(`output target changed before compare-and-write for ${output.path}`)
      await write(target, output.content, 'output')
      const verified = await readFile(target, 'utf8')
      if (contentDigest(verified) !== output.digest) throw new Error(`output digest verification failed for ${output.path}`)
      await hooks.afterOutputWrite?.({ output, target })
    }
  }
  const prepare = async ({ repoRoot, processorId, runId }) => mutex.run(async () => {
    if (!repoRoot || !processorId || !runId) throw new Error('repo root, processor ID, and run ID are required')
    const directory = runDirectory(stateRoot, runId)
    await mkdir(directory, { recursive: true }); await journal.preflight()
    const inputManifest = await ensureInput(directory)
    await reserveBatch({ directory, manifest: inputManifest, runId, processorId })
    await verifyInputs(inputManifest)
    const promptPath = join(directory, 'processor-prompt.json')
    if (await existing(promptPath) === null) await write(promptPath, json({ schema_version: 1, run_id: runId, batch_key: inputManifest.batch_key, inputs: inputManifest.inputs, output_schema: 1 }), 'processor-prompt')
    return Object.freeze({ run_id: runId, status: 'prepared', input_manifest: inputPath(directory), processor_prompt: promptPath })
  })
  const apply = async ({ repoRoot, processorId, runId, processorOutput }) => mutex.run(async () => {
    if (!repoRoot || !processorId || !runId) throw new Error('repo root, processor ID, and run ID are required')
    const directory = runDirectory(stateRoot, runId)
    await journal.preflight()
    const inputManifest = await loadInput(directory)
    const reservation = await ownedReservation({ directory, manifest: inputManifest, runId })
    if (reservation.state === 'completed') {
      await write(runReservationPath(directory), json(reservation), 'run-batch-completed')
      return Object.freeze({ run_id: runId, status: 'completed', input_manifest: inputPath(directory), output_manifest: outputPath(directory) })
    }
    const recovery = await inspectProjection({ inputManifest })
    const completedKeys = new Set(recovery?.completed_keys ?? [])
    const currentState = recovery.review_state
    const currentInputs = new Map((currentState.records ?? []).map(record => [`${record.artifact_id}\u0000${record.artifact_digest}`, record]))
    const statusIsRecoverable = input => {
      const key = `${input.artifact_id}\u0000${input.artifact_digest}`
      const status = currentInputs.get(key)?.projected_status
      return status === 'needs-process' || (status === 'processed' && completedKeys.has(key))
    }
    if (currentState.journal_digest !== inputManifest.journal_digest && recovery?.recoverable_journal !== true) throw new Error('Authoritative journal changed after processing prepare')
    if (inputManifest.inputs.some(input => !statusIsRecoverable(input))) throw new Error('Authoritative Needs process state changed after processing prepare')
    await verifyInputs(inputManifest)
    const outputManifest = await ensureOutput({ directory, inputManifest, processorOutput })
    await materialize(outputManifest)
    for (const input of inputManifest.inputs) {
      const outputs = outputManifest.outputs.filter(output => output.source_artifact_ids.includes(input.artifact_id))
      await hooks.beforeCompletion?.({ input, outputs })
      await journal.complete({ runId, batchKey: inputManifest.batch_key, processorId, input, outputs })
      await hooks.afterCompletion?.({ input, outputs })
    }
    await updateProjection({ inputManifest })
    await hooks.afterProjection?.({ inputManifest })
    const completed = { ...reservation, state: 'completed', completed_at: now() }
    await write(runReservationPath(directory), json(completed), 'run-batch-completed')
    await write(reservationPath(inputManifest.batch_key), json(completed), 'batch-completed')
    return Object.freeze({ run_id: runId, status: 'completed', input_manifest: inputPath(directory), output_manifest: outputPath(directory) })
  })
  const run = async input => {
    await prepare(input)
    const processorOutput = input.processorOutput ?? { schema_version: 1, outputs: await llm({ inputs: (await loadInput(runDirectory(stateRoot, input.runId))).inputs }) }
    return apply({ ...input, processorOutput })
  }
  return Object.freeze({ prepare, apply, run })
}
