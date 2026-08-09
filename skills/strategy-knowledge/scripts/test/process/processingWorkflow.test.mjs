import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createProcessingWorkflow } from '../../lib/process/processingWorkflow.mjs'
import { createProcessingProjection, main as processApproved } from '../../lib/process/cmd-process-approved.mjs'
import { rebuildReviewState } from '../../../../../tools/knowledge-dashboard/lib/reviewStateProjection.mjs'
import { createJourneyJournal, journeyDigest } from '../../../../../tools/knowledge-dashboard/lib/journeyJournal.mjs'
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

  it('updates an exact prior output but refuses a target changed after manifest freeze', async () => {
    const fixture = setup()
    try {
      mkdirSync(join(fixture.knowledgeRoot, 'domain'), { recursive: true })
      writeFileSync(join(fixture.knowledgeRoot, 'domain', 'a.md'), 'unexpected')
      let changed = false
      const workflow = createProcessingWorkflow({ ...fixture, hooks: { beforeOutputWrite: async ({ target }) => {
        if (!changed) { changed = true; writeFileSync(target, 'concurrent-change') }
      } } })
      await expect(workflow.run({ repoRoot: fixture.root, processorId: 'operator', runId: 'run-conflict' })).rejects.toThrow('changed before compare-and-write')
      expect(readFileSync(join(fixture.knowledgeRoot, 'domain', 'a.md'), 'utf8')).toBe('concurrent-change')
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

  it('durably reserves a prepared batch against a second run ID', async () => {
    const fixture = setup()
    try {
      const workflow = createProcessingWorkflow(fixture)
      await workflow.prepare({ repoRoot: fixture.root, processorId: 'operator-a', runId: 'run-prepare-a' })
      await expect(workflow.prepare({ repoRoot: fixture.root, processorId: 'operator-b', runId: 'run-prepare-b' })).rejects.toThrow(/reserved.*run-prepare-a/i)
      expect(JSON.parse(readFileSync(join(fixture.stateRoot, 'processing-runs', 'run-prepare-a', 'batch-reservation.json')))).toMatchObject({ state: 'prepared', run_id: 'run-prepare-a' })
    } finally { rmSync(fixture.root, { recursive: true, force: true }) }
  })

  it('rejects apply when authoritative Needs process state changed after prepare', async () => {
    const fixture = setup()
    try {
      let current = await fixture.readReviewState()
      const workflow = createProcessingWorkflow({ ...fixture, readReviewState: async () => current })
      await workflow.prepare({ repoRoot: fixture.root, processorId: 'operator', runId: 'run-stale' })
      current = { ...current, journal_digest: 'sha256:new-journal', records: current.records.map(record => ({ ...record, projected_status: 'rejected' })) }
      await expect(workflow.apply({ repoRoot: fixture.root, processorId: 'operator', runId: 'run-stale', processorOutput: { schema_version: 1, outputs: [] } })).rejects.toThrow(/authoritative.*changed|journal.*changed/i)
      expect(events(fixture.root)).toEqual([])
    } finally { rmSync(fixture.root, { recursive: true, force: true }) }
  })

  it('binds CLI manifests to the validated authoritative journal digest', async () => {
    const fixture = setup()
    const error = console.error
    const log = console.log
    try {
      mkdirSync(join(fixture.stateRoot, 'review-state'), { recursive: true })
      const journal = createJourneyJournal(join(fixture.stateRoot, 'journal'))
      const journalDigest = journeyDigest(await journal.read())
      const projection = { schema_version: 1, journal_digest: 'sha256:stale', records: [{
        artifact_id: 'proposal:a', artifact_digest: digest('source-a'), projected_status: 'needs-process', source_path: 'staging/a.json',
      }] }
      writeFileSync(join(fixture.stateRoot, 'review-state', 'current.json'), `${JSON.stringify(projection)}\n`)
      console.error = () => {}
      console.log = () => {}
      const args = ['prepare', '--state-root', fixture.stateRoot, '--knowledge-root', fixture.knowledgeRoot,
        '--repo-root', fixture.root, '--processor-id', 'operator', '--run-id', 'journal-bound']

      await expect(processApproved(args)).resolves.toBe(3)
      expect(existsSync(join(fixture.stateRoot, 'processing-runs', 'journal-bound', 'input-manifest.json'))).toBe(false)

      writeFileSync(join(fixture.stateRoot, 'review-state', 'current.json'), `${JSON.stringify({ ...projection, journal_digest: journalDigest })}\n`)
      await expect(processApproved(args)).resolves.toBe(0)
      expect(JSON.parse(readFileSync(join(fixture.stateRoot, 'processing-runs', 'journal-bound', 'input-manifest.json'))).journal_digest).toBe(journalDigest)
    } finally {
      console.error = error
      console.log = log
      rmSync(fixture.root, { recursive: true, force: true })
    }
  })

  it.each([
    ['malformed artifact digest', base => [{ ...base, artifact_digest: 'sha256:short' }]],
    ['conflicting duplicate exact-digest records', base => [
      { ...base, projected_status: 'rejected' },
      { ...base, projected_status: 'needs-process' },
    ]],
  ])('rejects %s before creating processor state', async (_label, recordsFor) => {
    const fixture = setup()
    const error = console.error
    const log = console.log
    try {
      mkdirSync(join(fixture.stateRoot, 'review-state'), { recursive: true })
      const journal = createJourneyJournal(join(fixture.stateRoot, 'journal'))
      const projectionPath = join(fixture.stateRoot, 'review-state', 'current.json')
      const base = {
        artifact_id: 'proposal:a', artifact_digest: digest('source-a'),
        projected_status: 'needs-process', source_path: 'staging/a.json',
      }
      const bytes = `${JSON.stringify({
        schema_version: 1, journal_digest: journeyDigest(await journal.read()), records: recordsFor(base),
      }, null, 2)}\n`
      writeFileSync(projectionPath, bytes)
      console.error = () => {}
      console.log = () => {}

      const result = await processApproved([
        'prepare', '--state-root', fixture.stateRoot, '--knowledge-root', fixture.knowledgeRoot,
        '--repo-root', fixture.root, '--processor-id', 'operator', '--run-id', 'invalid-projection',
      ])

      expect(result).toBe(3)
      expect(existsSync(join(fixture.stateRoot, 'processing-runs', 'invalid-projection', 'input-manifest.json'))).toBe(false)
      expect(readFileSync(projectionPath, 'utf8')).toBe(bytes)
    } finally {
      console.error = error
      console.log = log
      rmSync(fixture.root, { recursive: true, force: true })
    }
  })

  it('updates the production projection after CLI completion so the next invocation remains valid', async () => {
    const fixture = setup()
    const error = console.error
    const log = console.log
    try {
      mkdirSync(join(fixture.stateRoot, 'review-state'), { recursive: true })
      const journal = createJourneyJournal(join(fixture.stateRoot, 'journal'))
      const projectionPath = join(fixture.stateRoot, 'review-state', 'current.json')
      const record = { artifact_id: 'proposal:a', artifact_digest: digest('source-a'), projected_status: 'needs-process', source_path: 'staging/a.json' }
      writeFileSync(projectionPath, `${JSON.stringify({ schema_version: 1, journal_digest: journeyDigest(await journal.read()), records: [record] })}\n`)
      const processorOutput = join(fixture.root, 'processor-output.json')
      writeFileSync(processorOutput, JSON.stringify({ schema_version: 1, outputs: [{ path: 'domain/a.md', content: '---\nstatus: draft\n---\nA', source_artifact_ids: ['proposal:a'] }] }))
      console.error = () => {}
      console.log = () => {}
      const shared = ['--state-root', fixture.stateRoot, '--knowledge-root', fixture.knowledgeRoot, '--repo-root', fixture.root, '--processor-id', 'operator']
      await expect(processApproved(['prepare', ...shared, '--run-id', 'projection-refresh'])).resolves.toBe(0)
      await expect(processApproved(['apply', ...shared, '--run-id', 'projection-refresh', '--processor-output', processorOutput])).resolves.toBe(0)

      const refreshed = JSON.parse(readFileSync(projectionPath, 'utf8'))
      expect(refreshed.journal_digest).toBe(journeyDigest(await journal.read()))
      expect(refreshed.records).toEqual([expect.objectContaining({ artifact_id: 'proposal:a', projected_status: 'processed' })])
      await expect(processApproved(['prepare', ...shared, '--run-id', 'after-completion'])).resolves.toBe(0)
    } finally {
      console.error = error
      console.log = log
      rmSync(fixture.root, { recursive: true, force: true })
    }
  })

  it.each(['afterCompletion', 'afterProjection', 'batch-completed'])(
    'production projection recovery resumes after %s interruption', async boundary => {
      const fixture = setup()
      try {
        mkdirSync(join(fixture.stateRoot, 'review-state'), { recursive: true })
        const journal = createJourneyJournal(join(fixture.stateRoot, 'journal'))
        const projectionPath = join(fixture.stateRoot, 'review-state', 'current.json')
        writeFileSync(projectionPath, `${JSON.stringify({
          schema_version: 1, journal_digest: journeyDigest(await journal.read()), records: [{
            artifact_id: 'proposal:a', artifact_digest: digest('source-a'), projected_status: 'needs-process', source_path: 'staging/a.json',
          }],
        })}\n`)
        const projection = createProcessingProjection({ stateRoot: fixture.stateRoot })
        let interrupt = true
        const interruptOnce = async () => { if (interrupt) { interrupt = false; throw new Error(`interrupt:${boundary}`) } }
        const hooks = boundary === 'batch-completed'
          ? { afterDirectorySync: async ({ label }) => { if (label === boundary) await interruptOnce() } }
          : { [boundary]: interruptOnce }
        const first = createProcessingWorkflow({ ...fixture, ...projection, hooks })
        await expect(first.run({ repoRoot: fixture.root, processorId: 'operator', runId: `production-${boundary}` }))
          .rejects.toThrow(`interrupt:${boundary}`)

        const recovered = createProcessingWorkflow({ ...fixture, ...projection })
        await expect(recovered.run({ repoRoot: fixture.root, processorId: 'operator', runId: `production-${boundary}` }))
          .resolves.toMatchObject({ status: 'completed' })
        expect(JSON.parse(readFileSync(projectionPath, 'utf8')).records[0].projected_status).toBe('processed')
        const runRoot = join(fixture.stateRoot, 'processing-runs', `production-${boundary}`)
        expect(JSON.parse(readFileSync(join(runRoot, 'batch-reservation.json'), 'utf8')).state).toBe('completed')
        expect(events(fixture.root).filter(event => event.type === 'processing.completed')).toHaveLength(1)
      } finally { rmSync(fixture.root, { recursive: true, force: true }) }
    },
  )

  it('rejects an unrelated post-prepare journal event before changing the projection', async () => {
    const fixture = setup()
    try {
      mkdirSync(join(fixture.stateRoot, 'review-state'), { recursive: true })
      const journal = createJourneyJournal(join(fixture.stateRoot, 'journal'))
      const projectionPath = join(fixture.stateRoot, 'review-state', 'current.json')
      const projection = {
        schema_version: 1, journal_digest: journeyDigest(await journal.read()), records: [{
          artifact_id: 'proposal:a', artifact_digest: digest('source-a'), projected_status: 'needs-process', source_path: 'staging/a.json',
        }],
      }
      writeFileSync(projectionPath, `${JSON.stringify(projection, null, 2)}\n`)
      const productionProjection = createProcessingProjection({ stateRoot: fixture.stateRoot })
      const workflow = createProcessingWorkflow({ ...fixture, ...productionProjection })
      await workflow.prepare({ repoRoot: fixture.root, processorId: 'operator', runId: 'unrelated-suffix' })
      await journal.append({ type: 'sync.started', actor: 'other-operation', summary: 'Unrelated journal event' })
      const before = readFileSync(projectionPath)

      await expect(workflow.apply({
        repoRoot: fixture.root, processorId: 'operator', runId: 'unrelated-suffix',
        processorOutput: { schema_version: 1, outputs: [] },
      })).rejects.toThrow('Authoritative journal changed')

      expect(readFileSync(projectionPath)).toEqual(before)
    } finally { rmSync(fixture.root, { recursive: true, force: true }) }
  })

  it('rejects a journal event racing completion before atomically updating projection', async () => {
    const fixture = setup()
    try {
      mkdirSync(join(fixture.stateRoot, 'review-state'), { recursive: true })
      const journal = createJourneyJournal(join(fixture.stateRoot, 'journal'))
      const projectionPath = join(fixture.stateRoot, 'review-state', 'current.json')
      const projection = {
        schema_version: 1, journal_digest: journeyDigest(await journal.read()), records: [{
          artifact_id: 'proposal:a', artifact_digest: digest('source-a'), projected_status: 'needs-process', source_path: 'staging/a.json',
        }],
      }
      writeFileSync(projectionPath, `${JSON.stringify(projection, null, 2)}\n`)
      const productionProjection = createProcessingProjection({ stateRoot: fixture.stateRoot })
      const workflow = createProcessingWorkflow({ ...fixture, ...productionProjection, hooks: {
        afterCompletion: async () => journal.append({ type: 'sync.started', actor: 'other-operation', summary: 'Raced completion' }),
      } })
      await workflow.prepare({ repoRoot: fixture.root, processorId: 'operator', runId: 'completion-race' })
      const before = readFileSync(projectionPath)

      await expect(workflow.apply({
        repoRoot: fixture.root, processorId: 'operator', runId: 'completion-race',
        processorOutput: { schema_version: 1, outputs: [{ path: 'domain/a.md', content: '---\nstatus: draft\n---\nA', source_artifact_ids: ['proposal:a'] }] },
      })).rejects.toThrow('Authoritative journal changed')

      expect(readFileSync(projectionPath)).toEqual(before)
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

      const second = setup()
      const interrupted = createProcessingWorkflow({ ...second, hooks: { afterOutputWrite: async () => { throw new Error('interrupt') } } })
      await expect(interrupted.run({ repoRoot: second.root, processorId: 'operator', runId: 'tampered-output' })).rejects.toThrow('interrupt')
      const outputPath = join(second.stateRoot, 'processing-runs', 'tampered-output', 'proposed-output-manifest.json')
      writeFileSync(outputPath, readFileSync(outputPath, 'utf8').replace('status: published', 'status: corrupted'))
      await expect(createProcessingWorkflow(second).apply({ repoRoot: second.root, processorId: 'operator', runId: 'tampered-output', processorOutput: { schema_version: 1, outputs: [] } })).rejects.toThrow('output digest')
      expect(events(second.root)).toEqual([])
      rmSync(second.root, { recursive: true, force: true })
    } finally { rmSync(fixture.root, { recursive: true, force: true }) }
  })
})
