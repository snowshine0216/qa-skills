import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createProcessingWorkflow } from '../../lib/process/processingWorkflow.mjs'
import { rebuildReviewState } from '../../../../../tools/knowledge-dashboard/lib/reviewStateProjection.mjs'
import { createReviewCenterFixture } from '../../../../../tools/knowledge-dashboard/test/browser/reviewCenterFixtures.mjs'

const digest = value => `sha256:${createHash('sha256').update(value).digest('hex')}`
const setup = () => {
  const root = mkdtempSync(join(tmpdir(), 'approved-process-'))
  const stateRoot = join(root, 'state')
  const knowledgeRoot = join(root, 'knowledge')
  mkdirSync(join(knowledgeRoot, 'staging'), { recursive: true })
  writeFileSync(join(knowledgeRoot, 'staging', 'a.json'), 'source-a')
  const readReviewState = async () => ({ records: [
    { artifact_id: 'proposal:a', artifact_digest: digest('source-a'), projected_status: 'needs-process', path: 'staging/a.json' },
    { artifact_id: 'proposal:later', artifact_digest: digest('later'), projected_status: 'needs-review', path: 'staging/later.json' },
  ], journal_digest: 'sha256:journal' })
  const llm = async () => [{ path: 'domain/a.md', content: '---\nstatus: draft\n---\nA', source_artifact_ids: ['proposal:a'] }]
  return { root, stateRoot, knowledgeRoot, readReviewState, llm }
}
const events = root => existsSync(join(root, 'state', 'journal', 'events.jsonl'))
  ? readFileSync(join(root, 'state', 'journal', 'events.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse) : []

describe('approved knowledge processor', () => {
  it('preserves the Review Center immutable staging baseline after processing', async () => {
    const fixture = await createReviewCenterFixture()
    try {
      const input = {
        artifact_id: 'proposal:upload-recovery', artifact_digest: digest(fixture.immutableStagingBytes),
        projected_status: 'needs-process', source_path: 'staging/upload-recovery.json',
      }
      const workflow = createProcessingWorkflow({
        stateRoot: fixture.roots.stateRoot,
        knowledgeRoot: fixture.roots.knowledgeRoot,
        readReviewState: async () => ({ records: [input], journal_digest: 'sha256:review-center-fixture' }),
        llm: async () => { throw new Error('processor output must be supplied by the external worker') },
      })
      await fixture.runProcessorPath(() => workflow.run({
        repoRoot: fixture.root,
        processorId: 'operator',
        runId: 'review-center-immutable-staging',
        processorOutput: {
          schema_version: 1,
          outputs: [{
            path: 'domain/upload-recovery.md',
            content: '---\nstatus: draft\n---\n\nProcessed upload recovery evidence.\n',
            source_artifact_ids: [input.artifact_id],
          }],
        },
      }))
      expect(readFileSync(join(fixture.roots.knowledgeRoot, 'staging', 'upload-recovery.json'))).toEqual(fixture.immutableStagingBytes)
    } finally { await fixture.dispose() }
  })

  it('publishes only frozen Needs process sources, then appends one completion event', async () => {
    const fixture = setup()
    try {
      const workflow = createProcessingWorkflow(fixture)
      await workflow.run({ repoRoot: fixture.root, processorId: 'operator', runId: 'run-a' })
      const output = readFileSync(join(fixture.knowledgeRoot, 'domain', 'a.md'), 'utf8')
      expect(output).toContain('status: published')
      expect(readFileSync(join(fixture.knowledgeRoot, 'staging', 'a.json'), 'utf8')).toBe('source-a')
      expect(events(fixture.root)).toMatchObject([{ type: 'processing.completed', artifact_id: 'proposal:a', run_id: 'run-a' }])
      expect(existsSync(join(fixture.stateRoot, 'processing-runs', 'run-a', 'input-manifest.json'))).toBe(true)
    } finally { rmSync(fixture.root, { recursive: true, force: true }) }
  })

  it('resume verifies matching outputs and never duplicates completion events after interruption', async () => {
    const fixture = setup()
    try {
      let interrupted = true
      const workflow = createProcessingWorkflow({ ...fixture, hooks: { afterOutputWrite: async () => { if (interrupted) { interrupted = false; throw new Error('interrupt') } } } })
      await expect(workflow.run({ repoRoot: fixture.root, processorId: 'operator', runId: 'run-resume' })).rejects.toThrow('interrupt')
      await workflow.run({ repoRoot: fixture.root, processorId: 'operator', runId: 'run-resume' })
      await workflow.run({ repoRoot: fixture.root, processorId: 'operator', runId: 'run-resume' })
      expect(events(fixture.root).filter(event => event.type === 'processing.completed')).toHaveLength(1)
    } finally { rmSync(fixture.root, { recursive: true, force: true }) }
  })

  it('refuses a changed output target on resume and serializes global processing', async () => {
    const fixture = setup()
    try {
      mkdirSync(join(fixture.knowledgeRoot, 'domain'), { recursive: true })
      writeFileSync(join(fixture.knowledgeRoot, 'domain', 'a.md'), 'unexpected')
      const workflow = createProcessingWorkflow(fixture)
      await expect(workflow.run({ repoRoot: fixture.root, processorId: 'operator', runId: 'run-conflict' })).rejects.toThrow('output target differs')
      const locked = createProcessingWorkflow({ ...fixture, mutexOptions: { lockAttempts: 1, retryMs: 1 } })
      await expect(Promise.all([
        locked.run({ repoRoot: fixture.root, processorId: 'operator', runId: 'run-lock-a' }),
        locked.run({ repoRoot: fixture.root, processorId: 'operator', runId: 'run-lock-b' }),
      ])).rejects.toThrow(/processor is busy|output target differs/)
    } finally { rmSync(fixture.root, { recursive: true, force: true }) }
  })

  it.each(['beforeOutputWrite', 'afterOutputWrite', 'beforeCompletion', 'afterCompletion'])('resume survives %s interruption without duplicate output evidence', async hook => {
    const fixture = setup()
    try {
      let interrupt = true
      const workflow = createProcessingWorkflow({ ...fixture, hooks: { [hook]: async () => {
        if (interrupt) { interrupt = false; throw new Error(`${hook} interrupt`) }
      } } })
      await expect(workflow.run({ repoRoot: fixture.root, processorId: 'operator', runId: `run-${hook}` })).rejects.toThrow(`${hook} interrupt`)
      await workflow.run({ repoRoot: fixture.root, processorId: 'operator', runId: `run-${hook}` })
      expect(events(fixture.root).filter(event => event.type === 'processing.completed')).toHaveLength(1)
    } finally { rmSync(fixture.root, { recursive: true, force: true }) }
  })

  it('lock blocks a concurrent global processor', async () => {
    const fixture = setup()
    try {
      let release
      const waiting = new Promise(resolve => { release = resolve })
      const first = createProcessingWorkflow({ ...fixture, hooks: { beforeOutputWrite: async () => waiting }, mutexOptions: { lockAttempts: 1, retryMs: 1 } })
      const second = createProcessingWorkflow({ ...fixture, mutexOptions: { lockAttempts: 1, retryMs: 1 } })
      const active = first.run({ repoRoot: fixture.root, processorId: 'operator', runId: 'run-lock-a' })
      await new Promise(resolve => setTimeout(resolve, 10))
      await expect(second.run({ repoRoot: fixture.root, processorId: 'operator', runId: 'run-lock-b' })).rejects.toThrow('Approved knowledge processor is busy')
      release()
      await active
    } finally { rmSync(fixture.root, { recursive: true, force: true }) }
  })

  it('selects an exact staging path from a real rebuilt review projection', async () => {
    const fixture = setup()
    try {
      const artifact = { artifact_id: 'proposal:a', digest: digest('source-a'), status: 'staged', path: 'staging/a.json' }
      const review = await rebuildReviewState({ inventory: [artifact], journal: [{ schema_version: 1, event_id: 'approved', type: 'review.approved', artifact_id: artifact.artifact_id, artifact_digest: artifact.digest, actor: 'reviewer', comment: 'Approved.', status: 'needs-process' }] })
      const workflow = createProcessingWorkflow({ ...fixture, readReviewState: async () => ({ records: review.projection, journal_digest: review.digest }) })
      await workflow.run({ repoRoot: fixture.root, processorId: 'operator', runId: 'real-projection' })
      expect(JSON.parse(readFileSync(join(fixture.stateRoot, 'processing-runs', 'real-projection', 'input-manifest.json'))).inputs).toEqual([expect.objectContaining({ source_path: 'staging/a.json' })])
    } finally { rmSync(fixture.root, { recursive: true, force: true }) }
  })

  it('fsyncs the output directory before completion evidence', async () => {
    const fixture = setup()
    try {
      const order = []
      const workflow = createProcessingWorkflow({ ...fixture, hooks: {
        afterDirectorySync: async ({ label }) => order.push(label),
        beforeCompletion: async () => order.push('completion'),
      } })
      await workflow.run({ repoRoot: fixture.root, processorId: 'operator', runId: 'durable-order' })
      expect(order).toContain('output')
      expect(order.indexOf('output')).toBeLessThan(order.indexOf('completion'))
    } finally { rmSync(fixture.root, { recursive: true, force: true }) }
  })

  it('fails closed for tampered persisted input or output manifests without completion events', async () => {
    const fixture = setup()
    try {
      const workflow = createProcessingWorkflow(fixture)
      await workflow.prepare({ repoRoot: fixture.root, processorId: 'operator', runId: 'tampered-input' })
      const inputPath = join(fixture.stateRoot, 'processing-runs', 'tampered-input', 'input-manifest.json')
      writeFileSync(inputPath, readFileSync(inputPath, 'utf8').replace('sha256:', 'sha256:tampered'))
      await expect(workflow.apply({ repoRoot: fixture.root, processorId: 'operator', runId: 'tampered-input', processorOutput: { schema_version: 1, outputs: [] } })).rejects.toThrow('manifest digest')
      expect(events(fixture.root)).toEqual([])

      const interrupted = createProcessingWorkflow({ ...fixture, hooks: { afterOutputWrite: async () => { throw new Error('interrupt') } } })
      await expect(interrupted.run({ repoRoot: fixture.root, processorId: 'operator', runId: 'tampered-output' })).rejects.toThrow('interrupt')
      const outputPath = join(fixture.stateRoot, 'processing-runs', 'tampered-output', 'proposed-output-manifest.json')
      writeFileSync(outputPath, readFileSync(outputPath, 'utf8').replace('status: published', 'status: corrupted'))
      await expect(workflow.apply({ repoRoot: fixture.root, processorId: 'operator', runId: 'tampered-output', processorOutput: { schema_version: 1, outputs: [] } })).rejects.toThrow('output digest')
      expect(events(fixture.root)).toEqual([])
    } finally { rmSync(fixture.root, { recursive: true, force: true }) }
  })
})
