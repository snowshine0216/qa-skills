import { createHash, randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { appendFileSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../test-support/childTimeouts.mjs'
import { createFeedbackRequestStore } from '../lib/feedbackRequestStore.mjs'
import { appendFeedback, readFeedback } from '../lib/feedbackStore.mjs'
import { createJourneyJournal } from '../lib/journeyJournal.mjs'

const roots = []
const TWO_NODE_TEST_TIMEOUT_MS = NODE_TIMEOUT_MS * 2 + 5_000
const holdFeedbackLock = join(import.meta.dirname, 'helpers', 'holdFeedbackLock.mjs')
const holdFeedbackBoundary = join(import.meta.dirname, 'helpers', 'holdFeedbackBoundary.mjs')
const submitFeedbackRequest = join(import.meta.dirname, 'helpers', 'submitFeedbackRequest.mjs')
const freshRoot = () => { const root = mkdtempSync(join(tmpdir(), 'feedback-request-')); roots.push(root); return root }
const waitForFile = async path => {
  await expect.poll(() => {
    try { return readFileSync(path, 'utf8') } catch { return '' }
  }, { timeout: NODE_TIMEOUT_MS }).not.toBe('')
}
const spawnNode = arguments_ => spawn(process.execPath, arguments_, {
  stdio: ['ignore', 'pipe', 'pipe'], timeout: NODE_TIMEOUT_MS, killSignal: 'SIGKILL',
})
const waitForExit = child => child.exitCode !== null || child.signalCode !== null
  ? Promise.resolve([child.exitCode, child.signalCode])
  : once(child, 'exit')
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

const payload = (requestId = randomUUID(), note = 'Explain why this is useful.') => ({
  request_id: requestId, artifact_id: 'draft-article', artifact_digest: `sha256:${'a'.repeat(64)}`,
  reviewer: 'qa-owner', note,
})

const stable = value => Array.isArray(value)
  ? `[${value.map(stable).join(',')}]`
  : value && typeof value === 'object'
    ? `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable(value[key])}`).join(',')}}`
    : JSON.stringify(value)
const feedbackHash = value => `sha256:${createHash('sha256').update(JSON.stringify(value, Object.keys(value).sort())).digest('hex')}`
const journeyHash = value => `sha256:${createHash('sha256').update(stable(value)).digest('hex')}`
const withoutHistoricalFields = (event, hash) => {
  const { submission_status: _submissionStatus, source_path: _sourcePath, feedback_type: _feedbackType, event_hash: _eventHash, ...legacy } = event
  return { ...legacy, event_hash: hash(legacy) }
}

const createStore = (root, options = {}) => {
  const { feedbackOptions = {}, journalOptions = {}, ...storeOptions } = options
  const feedbackRoot = join(root, 'feedback')
  const journal = createJourneyJournal(join(root, 'journal'), {
    now: () => '2026-08-05T00:00:01.000Z', ...journalOptions,
  })
  const store = createFeedbackRequestStore({
    root: join(feedbackRoot, 'requests'),
    persistFeedback: input => appendFeedback(feedbackRoot, input, {
      now: '2026-08-05T00:00:00.000Z', ...feedbackOptions,
    }),
    persistActivity: journal.append,
    ...storeOptions,
  })
  return { feedbackRoot, journal, store }
}

describe('feedback request store', () => {
  it('verifies historical v1 hashes and recursively protects nested schema-v2 snapshots', async () => {
    const root = freshRoot(), feedbackRoot = join(root, 'feedback')
    await appendFeedback(feedbackRoot, { ...payload(), action: 'feedback', event_id: 'feedback:v1' })
    await appendFeedback(feedbackRoot, {
      schema_version: 2, request_id: randomUUID(), event_id: 'feedback:v2', created_at: '2026-08-07T00:00:00.000Z',
      action: 'feedback', query: 'history', reviewer: 'qa-owner', note: 'Expected history first.',
      selected_result: {
        rank: 1, score: 12, artifact_id: 'live:history', artifact_digest: `sha256:${'b'.repeat(64)}`,
        title: 'History', path: 'domain/history.md', category: 'domain', excerpt: 'captured',
        matches: [{ field: 'title', tokens: ['history'] }],
      },
    })
    expect((await readFeedback(feedbackRoot)).map(event => event.event_id)).toEqual(['feedback:v1', 'feedback:v2'])
    const path = join(feedbackRoot, 'feedback-events.jsonl')
    const [v1, v2] = readFileSync(path, 'utf8').trimEnd().split('\n').map(JSON.parse)
    writeFileSync(path, `${JSON.stringify(v1)}\n${JSON.stringify({ ...v2, selected_result: { ...v2.selected_result, title: 'tampered' } })}\n`)
    await expect(readFeedback(feedbackRoot)).rejects.toThrow(/hash chain/i)
  })

  it('recovers one unterminated trailing record but rejects malformed committed records', async () => {
    const root = freshRoot()
    const feedbackRoot = join(root, 'feedback')
    const first = payload()
    const firstInput = { ...first, action: 'feedback', event_id: `feedback:${first.request_id}` }
    await appendFeedback(feedbackRoot, firstInput)
    const path = join(feedbackRoot, 'feedback-events.jsonl')
    appendFileSync(path, '{"partial":')

    expect(await readFeedback(feedbackRoot)).toHaveLength(1)
    await expect(appendFeedback(feedbackRoot, firstInput)).resolves.toMatchObject({ deduplicated: true })
    expect(readFileSync(path, 'utf8')).not.toContain('{"partial":')
    appendFileSync(path, '{"partial":')
    const second = payload()
    await appendFeedback(feedbackRoot, { ...second, action: 'feedback', event_id: `feedback:${second.request_id}` })
    expect(await readFeedback(feedbackRoot)).toHaveLength(2)
    expect(readFileSync(path, 'utf8')).not.toContain('{"partial":')

    const [firstLine, secondLine] = readFileSync(path, 'utf8').trimEnd().split('\n')
    writeFileSync(path, `${firstLine}\n{"malformed":}\n${secondLine}\n`)
    await expect(readFeedback(feedbackRoot)).rejects.toThrow(/committed|JSON/i)
  })

  it('rejects a non-UUID request before creating a claim or effects', async () => {
    const root = freshRoot()
    const { feedbackRoot, journal, store } = createStore(root)

    await expect(store.submit(payload('not-a-uuid'))).rejects.toThrow(/UUID/i)
    expect(await readFeedback(feedbackRoot)).toEqual([])
    expect(await journal.read()).toEqual([])
    expect(() => readdirSync(join(feedbackRoot, 'requests'))).toThrow()
  })

  it('recovers a claimed request after its feedback lock owner is killed', async () => {
    const root = freshRoot()
    const readyPath = join(root, 'feedback-lock-ready')
    const request = payload()
    const child = spawn(process.execPath, [holdFeedbackLock, root, readyPath, JSON.stringify(request)], {
      stdio: ['ignore', 'pipe', 'pipe'], timeout: NODE_TIMEOUT_MS, killSignal: 'SIGKILL',
    })
    try {
      await waitForFile(readyPath)
      child.kill('SIGKILL')
      await once(child, 'exit')

      const { feedbackRoot, journal, store } = createStore(root)
      const recovered = await store.submit(request)
      expect(recovered).toMatchObject({
        event: { event_id: `feedback:${request.request_id}` },
        activity_event: { event_id: `journey:feedback:${request.request_id}` },
      })
      expect(await readFeedback(feedbackRoot)).toHaveLength(1)
      expect(await journal.read()).toHaveLength(1)
    } finally {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
    }
  })

  it('retries after feedback persistence with one feedback and one stable Activity event', async () => {
    const root = freshRoot()
    let failOnce = true
    const { feedbackRoot, journal, store } = createStore(root, {
      afterFeedbackPersisted: async () => {
        if (!failOnce) return
        failOnce = false
        throw new Error('injected after feedback persistence')
      },
    })
    const request = payload()

    await expect(store.submit(request)).rejects.toThrow('injected after feedback persistence')
    expect(await readFeedback(feedbackRoot)).toHaveLength(1)
    expect(await journal.read()).toHaveLength(0)
    const claimPath = join(feedbackRoot, 'requests', `${request.request_id}.json`)
    const claimBytes = readFileSync(claimPath)

    const retried = await store.submit(request)
    expect(retried).toMatchObject({
      event: { event_id: `feedback:${request.request_id}` },
      activity_event: { event_id: `journey:feedback:${request.request_id}` },
    })
    expect(await readFeedback(feedbackRoot)).toHaveLength(1)
    expect(await journal.read()).toEqual([
      expect.objectContaining({
        event_id: `journey:feedback:${request.request_id}`,
        type: 'artifact.feedback', evidence_refs: [`feedback:${request.request_id}`],
      }),
    ])
    expect(readFileSync(claimPath)).toEqual(claimBytes)
  })

  it('persists event-time submission status and source path in both feedback records', async () => {
    const root = freshRoot()
    const { feedbackRoot, journal, store } = createStore(root)
    const request = payload()

    const result = await store.submit(request, {
      validateNew: async () => ({ submission_status: 'draft', source_path: 'domain/draft.md' }),
    })

    expect(result.event).toMatchObject({ submission_status: 'draft', source_path: 'domain/draft.md' })
    expect(result.activity_event).toMatchObject({ submission_status: 'draft', source_path: 'domain/draft.md' })
    expect(await readFeedback(feedbackRoot)).toEqual([
      expect.objectContaining({ submission_status: 'draft', source_path: 'domain/draft.md' }),
    ])
    expect(await journal.read()).toEqual([
      expect.objectContaining({ submission_status: 'draft', source_path: 'domain/draft.md' }),
    ])
  })

  it('keeps append-only feedback history readable after an idempotent replay', async () => {
    const root = freshRoot()
    const { feedbackRoot, journal, store } = createStore(root)
    const request = payload()

    const first = await store.submit(request, {
      validateNew: async () => ({ submission_status: 'needs-review', source_path: 'staging/proposal.json' }),
    })
    const replay = await store.submit(request)

    expect(replay).toMatchObject({ deduplicated: true, event: first.event, activity_event: first.activity_event })
    expect(await readFeedback(feedbackRoot)).toEqual([expect.objectContaining({
      event_id: first.event.event_id, note: request.note, submission_status: 'needs-review', source_path: 'staging/proposal.json',
    })])
    expect(await journal.read()).toEqual([expect.objectContaining({
      event_id: first.activity_event.event_id, evidence_refs: [first.event.event_id], submission_status: 'needs-review', source_path: 'staging/proposal.json',
    })])
  })

  it('reconciles a schema-v1 feedback claim created before event-time context existed', async () => {
    const root = freshRoot()
    const request = payload()
    const interrupted = createStore(root, { afterClaimPersisted: async () => { throw new Error('stop after claim') } })
    await expect(interrupted.store.submit(request)).rejects.toThrow('stop after claim')
    const claimPath = join(interrupted.feedbackRoot, 'requests', `${request.request_id}.json`)
    const { context: _context, ...legacyClaim } = JSON.parse(readFileSync(claimPath, 'utf8'))
    writeFileSync(claimPath, `${JSON.stringify(legacyClaim)}\n`)

    const recovered = await createStore(root).store.reconcileAll()

    expect(recovered).toMatchObject({ recovered: 1, results: [{ activity_event: { schema_version: 1 } }] })
  })

  it('reconciles completed legacy effects that omit historical context while retaining carried-field conflicts', async () => {
    const root = freshRoot()
    const request = payload()
    const { feedbackRoot, journal, store } = createStore(root)
    await store.submit(request)

    const claimPath = join(feedbackRoot, 'requests', `${request.request_id}.json`)
    const { context: _context, ...legacyClaim } = JSON.parse(readFileSync(claimPath, 'utf8'))
    writeFileSync(claimPath, `${JSON.stringify(legacyClaim)}\n`)
    const feedbackPath = join(feedbackRoot, 'feedback-events.jsonl')
    const savedFeedback = JSON.parse(readFileSync(feedbackPath, 'utf8'))
    writeFileSync(feedbackPath, `${JSON.stringify(withoutHistoricalFields(savedFeedback, feedbackHash))}\n`)
    const activityPath = join(root, 'journal', 'events.jsonl')
    const savedActivity = JSON.parse(readFileSync(activityPath, 'utf8'))
    writeFileSync(activityPath, `${JSON.stringify(withoutHistoricalFields(savedActivity, journeyHash))}\n`)

    await expect(createStore(root).store.reconcileAll()).resolves.toMatchObject({
      recovered: 1, results: [{ event: { deduplicated: true }, activity_event: { deduplicated: true } }],
    })

    const incompatibleFeedback = { ...withoutHistoricalFields(savedFeedback, feedbackHash), submission_status: 'draft' }
    const { event_hash: _eventHash, ...feedbackPayload } = incompatibleFeedback
    writeFileSync(feedbackPath, `${JSON.stringify({ ...feedbackPayload, event_hash: feedbackHash(feedbackPayload) })}\n`)
    await expect(createStore(root).store.reconcileAll()).rejects.toThrow('Feedback event ID conflict')
  })

  it('serializes identical races and rejects a different payload for the claimed UUID', async () => {
    const root = freshRoot()
    const { feedbackRoot, journal, store } = createStore(root)
    const request = payload()

    const results = await Promise.all([store.submit(request), store.submit({ ...request })])
    expect(results.map(result => result.deduplicated).sort()).toEqual([false, true])
    expect(new Set(results.map(result => result.event.event_id))).toEqual(new Set([`feedback:${request.request_id}`]))
    expect(new Set(results.map(result => result.activity_event.event_id))).toEqual(new Set([`journey:feedback:${request.request_id}`]))
    expect(await readFeedback(feedbackRoot)).toHaveLength(1)
    expect(await journal.read()).toHaveLength(1)
    expect(readdirSync(join(feedbackRoot, 'requests'))).toEqual([`${request.request_id}.json`])

    await expect(store.submit({ ...request, note: 'A conflicting note.' })).rejects.toThrow(/conflict.*note/i)
    expect(await readFeedback(feedbackRoot)).toHaveLength(1)
    expect(await journal.read()).toHaveLength(1)
  })

  it('serializes an independent two-process request race with stable effects and a conflict diff', {
    timeout: TWO_NODE_TEST_TIMEOUT_MS,
  }, async () => {
    const root = freshRoot(), barrier = join(root, 'go'), request = payload()
    const processes = [0, 1].map(index => spawnNode([
      submitFeedbackRequest, root, barrier, join(root, `started-${index}`), join(root, `output-${index}`), JSON.stringify(request),
    ]))
    try {
      await Promise.all([0, 1].map(index => waitForFile(join(root, `started-${index}`))))
      const exits = processes.map(waitForExit)
      writeFileSync(barrier, 'go\n')
      await Promise.all(exits)
      const results = [0, 1].map(index => JSON.parse(readFileSync(join(root, `output-${index}`), 'utf8')).result)
      expect(results.map(result => result.deduplicated).sort()).toEqual([false, true])
      expect(new Set(results.map(result => result.event.event_id))).toEqual(new Set([`feedback:${request.request_id}`]))
      expect(new Set(results.map(result => result.activity_event.event_id))).toEqual(new Set([`journey:feedback:${request.request_id}`]))
      const { feedbackRoot, journal } = createStore(root)
      expect(readdirSync(join(feedbackRoot, 'requests')).filter(name => name.endsWith('.json'))).toEqual([`${request.request_id}.json`])
      expect(await readFeedback(feedbackRoot)).toHaveLength(1)
      expect(await journal.read()).toHaveLength(1)

      const conflictBarrier = join(root, 'conflict-go'), conflictOutput = join(root, 'conflict-output')
      writeFileSync(conflictBarrier, 'go\n')
      const conflict = spawnNode([
        submitFeedbackRequest, root, conflictBarrier, join(root, 'conflict-started'), conflictOutput,
        JSON.stringify({ ...request, note: 'A conflicting note.' }),
      ])
      await waitForExit(conflict)
      expect(JSON.parse(readFileSync(conflictOutput, 'utf8')).error).toEqual({
        message: expect.stringMatching(/conflict.*note/i), code: 'FEEDBACK_REQUEST_CONFLICT',
        diff: {
          request_id: request.request_id, differing_fields: ['note'],
          existing_payload_digest: expect.stringMatching(/^sha256:/), received_payload_digest: expect.stringMatching(/^sha256:/),
        },
      })
    } finally {
      processes.forEach(child => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL') })
    }
  })

  it.each(['claim', 'feedback_append', 'feedback_fsync', 'activity_append', 'activity_fsync'])(
    'retries exactly once after a subprocess crash at the %s durability boundary', async boundary => {
      const root = freshRoot(), readyPath = join(root, `${boundary}-ready`), request = payload()
      const child = spawnNode([holdFeedbackBoundary, root, readyPath, boundary, JSON.stringify(request)])
      try {
        await waitForFile(readyPath)
        const exited = waitForExit(child)
        child.kill('SIGKILL')
        await exited
        const feedbackFsyncModes = [], activityFsyncModes = []
        const { feedbackRoot, journal, store } = createStore(root, {
          feedbackOptions: { durableHooks: {
            afterFsync: (_event, detail) => feedbackFsyncModes.push(detail?.mode),
          } },
          journalOptions: { durableHooks: {
            afterFsync: (_event, detail) => activityFsyncModes.push(detail?.mode),
          } },
        })
        const result = await store.submit(request)
        expect(result).toMatchObject({
          event: { event_id: `feedback:${request.request_id}` },
          activity_event: { event_id: `journey:feedback:${request.request_id}` },
        })
        expect(readdirSync(join(feedbackRoot, 'requests')).filter(name => name.endsWith('.json'))).toEqual([`${request.request_id}.json`])
        expect(await readFeedback(feedbackRoot)).toHaveLength(1)
        expect(await journal.read()).toHaveLength(1)
        expect(feedbackFsyncModes).toEqual([boundary === 'claim' ? 'append' : 'existing'])
        expect(activityFsyncModes).toEqual([
          ['activity_append', 'activity_fsync'].includes(boundary) ? 'existing' : 'append',
        ])
      } finally {
        if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
      }
    },
  )
})
