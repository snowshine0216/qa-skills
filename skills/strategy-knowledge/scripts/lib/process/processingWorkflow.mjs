import { mkdir, readFile, rename, stat, writeFile } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'
import { createProcessMutex } from '../../../../../lib/processMutex.mjs'
import { parse, serialize } from '../article-schema/articleFrontmatter.mjs'
import { createProcessingManifest, createProposedOutputManifest, verifyStagingInput, contentDigest } from './processingManifest.mjs'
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
const writeAtomic = async (path, content) => {
  await mkdir(dirname(path), { recursive: true })
  const temp = `${path}.${process.pid}.tmp`
  await writeFile(temp, content, 'utf8')
  await rename(temp, path)
}
const readJson = async path => JSON.parse(await readFile(path, 'utf8'))
const existing = async path => {
  try { await stat(path); return readFile(path, 'utf8') } catch (error) { if (error.code === 'ENOENT') return null; throw error }
}

export function createProcessingWorkflow({ stateRoot, knowledgeRoot, readReviewState, llm, now = () => new Date().toISOString(), hooks = {}, mutexOptions = {} }) {
  const journal = createProcessingJournal({ stateRoot, now })
  const mutex = createProcessMutex(stateRoot, 'approved-knowledge-processor', { now, operationType: 'knowledge.process-approved', busyLabel: 'Approved knowledge processor', ...mutexOptions })
  const ensureInput = async ({ directory, runId }) => {
    const path = join(directory, 'input-manifest.json')
    const current = await existing(path)
    if (current) return JSON.parse(current)
    const reviewState = await readReviewState()
    const manifest = createProcessingManifest({ reviewState, journalDigest: reviewState.journal_digest ?? 'sha256:unknown', workflowId })
    await writeAtomic(path, json(manifest))
    return manifest
  }
  const ensureOutput = async ({ directory, inputManifest }) => {
    const path = join(directory, 'proposed-output-manifest.json')
    const current = await existing(path)
    if (current) return JSON.parse(current)
    const outputs = (await llm({ inputs: inputManifest.inputs, batch_key: inputManifest.batch_key }))
      .map(output => ({ ...output, content: publish(output.content) }))
    const manifest = createProposedOutputManifest({ inputManifest, outputs })
    await writeAtomic(path, json(manifest))
    return manifest
  }
  const verifyInputs = async manifest => Promise.all(manifest.inputs.map(async input => verifyStagingInput(input, await readFile(confined(knowledgeRoot, input.path)))))
  const materialize = async manifest => {
    for (const output of manifest.outputs) {
      const target = confined(knowledgeRoot, output.path)
      const content = output.content
      const expected = contentDigest(content)
      const present = await existing(target)
      if (present !== null && contentDigest(present) !== expected) throw new Error(`output target differs for ${output.path}`)
      await hooks.beforeOutputWrite?.({ output, target })
      if (present === null) await writeAtomic(target, content)
      const verified = await readFile(target, 'utf8')
      if (contentDigest(verified) !== expected) throw new Error(`output digest verification failed for ${output.path}`)
      await hooks.afterOutputWrite?.({ output, target })
    }
  }
  const run = async ({ repoRoot, processorId, runId }) => mutex.run(async () => {
    if (!repoRoot || !processorId || !runId) throw new Error('repo root, processor ID, and run ID are required')
    const directory = runDirectory(stateRoot, runId)
    await mkdir(directory, { recursive: true })
    await journal.preflight()
    const inputManifest = await ensureInput({ directory, runId })
    await verifyInputs(inputManifest)
    const outputManifest = await ensureOutput({ directory, inputManifest })
    await materialize(outputManifest)
    for (const input of inputManifest.inputs) {
      const outputs = outputManifest.outputs.filter(output => output.source_artifact_ids.includes(input.artifact_id))
      await hooks.beforeCompletion?.({ input, outputs })
      await journal.complete({ runId, processorId, input, outputs })
      await hooks.afterCompletion?.({ input, outputs })
    }
    return Object.freeze({ run_id: runId, status: 'completed', input_manifest: join(directory, 'input-manifest.json'), output_manifest: join(directory, 'proposed-output-manifest.json') })
  })
  return Object.freeze({ run })
}
