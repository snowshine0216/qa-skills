import { expect, test } from 'vitest'
import { runFixConfirmation } from '../../../lib/domains/confirmation/workflow.mjs'
import { input, setup, target } from './fixtures.mjs'

test('same supplied source replay is a no-op, changed payload conflicts without reexecuting', async () => {
  const dependencies = setup()
  const first = await runFixConfirmation(input(), dependencies)
  const second = await runFixConfirmation(input(), { ...dependencies, executor: () => { throw new Error('Must not execute replay') },
    clock: () => '2026-10-13T10:00:00+08:00' })
  expect(second).toMatchObject({ workId: first.workId, revisionId: first.revisionId, save: { replay: true } })
  const changed = await runFixConfirmation({ ...input(), scope: 'different scope' }, dependencies)
  expect(changed).toMatchObject({ exitCode: 1, error: 'SOURCE_CONFLICT', save: { status: 'not-saved' } })
  expect((await dependencies.store.read(first.workId)).history).toHaveLength(5)
})

test.each(['complete', 'partial', 'denied', 'unavailable', 'failed', 'not-read', 'not-applicable'])('source receipt %s survives without inventing fact authority', async status => {
  const dependencies = setup()
  const receipt = { sourceId: 'supplied-source', status, presence: status === 'complete' ? 'successfully-empty' : 'unknown',
    coverage: 'Contained snapshot only', omissions: ['No historical membership'], asOf: '2026-10-12T10:00:00+08:00' }
  const result = await runFixConfirmation(input(), { ...dependencies, source: { read: async () => ({ receipt }) } })
  expect((await dependencies.store.read(result.workId)).snapshot.sources).toContainEqual(receipt)
})

test('save failure returns explicit unsaved same-contract payload and preserves previous checkpoint', async () => {
  const dependencies = setup(), store = dependencies.store
  const result = await runFixConfirmation(input(), { ...dependencies, store: { ...store, append: async request => {
    if (request.payload.lifecycle === 'completed') throw new Error('Disk unavailable')
    return store.append(request)
  } } })
  expect(result).toMatchObject({ exitCode: 3, verdict: 'confirmed', save: { status: 'unsaved', verified: false },
    export: { schema: 'q4-workflow-evidence/v1', disposition: 'pending-import', snapshot: { lifecycle: 'completed' } } })
  expect((await store.read(result.workId)).snapshot).toMatchObject({ lifecycle: 'running', verdict: null })
})

test('invalid contracts and missing executor expose exit 1 and 2 with structured states', async () => {
  expect(await runFixConfirmation({ ...input(), apiVersion: 'q4-workflow/v2' }, setup())).toMatchObject({ exitCode: 1, verdict: null })
  expect(await runFixConfirmation(input(), { ...setup(), executor: undefined })).toMatchObject({ exitCode: 2, verdict: null })
  expect(await runFixConfirmation({ ...input(), permitted: false }, setup())).toMatchObject({ exitCode: 1, save: { status: 'not-saved' } })
  expect(await runFixConfirmation({ ...input(), checks: [{ ...input().checks[0], required: 'true' }] }, setup())).toMatchObject({ exitCode: 1 })
})

test('unsafe evidence never enters a checkpoint or recovery payload', async () => {
  const dependencies = setup()
  const result = await runFixConfirmation(input(), { ...dependencies, executor: async () => ({ status: 'pass', target,
    evidence: [{ content: 'password=synthetic-secret', sanitized: true, sha256: 'bad', target }] }) })
  expect(result).toMatchObject({ exitCode: 3, verdict: null, error: 'UNSAFE_CONTENT' })
  expect(JSON.stringify(result)).not.toContain('synthetic-secret')
  expect((await dependencies.store.read(result.workId)).snapshot.observations).toEqual([])
})

test('unsanitized supplied bytes are rejected and running checkpoint replay reports incomplete lifecycle', async () => {
  const dependencies = setup(), store = dependencies.store
  const unsafe = await runFixConfirmation(input(), { ...dependencies, executor: async () => ({ status: 'pass', target,
    evidence: [{ content: 'unsanitized raw text', sanitized: false, sha256: 'bad', target }] }) })
  expect(unsafe).toMatchObject({ exitCode: 3, error: 'UNSAFE_CONTENT' })
  const replay = await runFixConfirmation(input(), dependencies)
  expect(replay).toMatchObject({ exitCode: 3, lifecycle: 'running', verdict: null, save: { replay: true } })
  expect((await store.read(replay.workId)).snapshot.observations).toEqual([])
})

test('adapter mutation cannot rewrite supplied scope, target or check and compatible fingerprints remain saved', async () => {
  const dependencies = setup(), supplied = input(), before = JSON.stringify(supplied), execute = dependencies.executor
  const result = await runFixConfirmation(supplied, { ...dependencies, executor: async (check, context) => {
    const observed = await execute(check)
    check.oracle = 'tampered oracle'
    context.target.artifact = 'tampered build'
    return observed
  } })
  expect(JSON.stringify(supplied)).toBe(before)
  expect(result.verdict).toBe('confirmed')
  const saved = await dependencies.store.read(result.workId)
  expect(saved.snapshot.target.artifact).toBe('test-build-1')
  expect(saved.snapshot.observations.every(item => typeof item.fingerprint === 'string' && item.fingerprint.length === 64)).toBe(true)
})

test('malformed facts are contract errors and incomplete target identity stays inconclusive', async () => {
  const dependencies = setup()
  expect(await runFixConfirmation({ ...input(), symptom: { invented: true } }, dependencies)).toMatchObject({ exitCode: 1 })
  expect(await runFixConfirmation({ ...input(), extras: { value: Number.NaN } }, dependencies)).toMatchObject({ exitCode: 1 })
  expect(await runFixConfirmation({ ...input(), target: { artifact: 'test-build-1' } }, dependencies)).toMatchObject({ verdict: 'inconclusive' })
})

test('save failure export retains the intended revision envelope and saved checkpoint receipt', async () => {
  const dependencies = setup(), store = dependencies.store
  const result = await runFixConfirmation(input(), { ...dependencies, store: { ...store, append: async request => {
    if (request.payload.lifecycle === 'completed') throw new Error('Disk unavailable')
    return store.append(request)
  } } })
  expect(result.export).toMatchObject({ sourceKey: 'supplied:case-1:closeout', actor: 'operator',
    recordedAt: '2026-10-12T10:00:00+08:00', revision: { predecessor: result.revisionId, schema: 'q4-workflow-evidence/v1' } })
  expect(result.export.revision.revisionId).toMatch(/^revision-/)
  expect(result.checkpoint).toMatchObject({ save: { status: 'saved', verified: true } })
})

test('explicit supplied zero and not-applicable resource groups survive automatic saving', async () => {
  const dependencies = setup()
  const effort = { state: 'known', value: 0, source: 'operator', measurementProvenance: 'observed-manual-log' }
  const usage = { state: 'not-applicable', reason: 'No model call', source: 'operator' }
  const result = await runFixConfirmation({ ...input(), effort, usage }, dependencies)
  const saved = await dependencies.store.read(result.workId)
  expect(saved.snapshot.effort).toEqual(effort)
  expect(saved.snapshot.usage).toEqual(usage)
})

test('compact card exposes evidence gaps and unknown result resources without discarding detailed history', async () => {
  const dependencies = setup(), execute = dependencies.executor
  const result = await runFixConfirmation(input(), { ...dependencies, executor: async check => {
    const observation = await execute(check)
    return { ...observation, evidence: [{ ...observation.evidence[0], sha256: 'bad' }], limitations: ['Synthetic supplied scope only'] }
  } })
  expect(result.gaps).toContain('Check repro: evidence SHA-256 mismatch')
  expect(result.limitations).toContain('Synthetic supplied scope only')
  expect(result.effort).toMatchObject({ state: 'unknown' })
  expect(result.usage).toMatchObject({ state: 'unknown' })
  const saved = await dependencies.store.read(result.workId)
  expect(saved.snapshot.residualRisk).toMatchObject({ state: 'unknown' })
  expect(saved.snapshot.dueTime).toMatchObject({ state: 'unknown' })
})

test('later adapter mutation cannot alter an already checkpointed observation or source receipt', async () => {
  const dependencies = setup(), execute = dependencies.executor
  const receipt = { sourceId: 'permitted-source', status: 'partial', coverage: 'Supplied facts only' }
  let earlier
  const result = await runFixConfirmation(input(), { ...dependencies, source: { read: async () => ({ receipt }) },
    executor: async check => {
      if (earlier) { earlier.evidence[0].content = 'Later external mutation'; receipt.status = 'complete'; earlier.eventTime.value = '2025-01-01T00:00:00Z' }
      const observation = { ...await execute(check), eventTime: { state: 'known', value: '2026-10-12T02:00:00Z', source: 'executor' } }
      if (!earlier) earlier = observation
      return observation
    } })
  expect(result.verdict).toBe('confirmed')
  const saved = await dependencies.store.read(result.workId)
  expect(saved.snapshot.observations[0].evidence[0].content).toBe('Sanitized observation for repro')
  expect(saved.snapshot.sources[0].status).toBe('partial')
  expect(saved.snapshot.observations[0].eventTime.value).toBe('2026-10-12T02:00:00Z')
})

test.each(['symptom', 'artifact'])('blank %s identity cannot establish confirmation even with matching supplied passes', async field => {
  const dependencies = setup(), execute = dependencies.executor
  const supplied = field === 'symptom' ? { ...input(), symptom: ' ' } :
    { ...input(), target: { ...target, artifact: ' ' } }
  const result = await runFixConfirmation(supplied, { ...dependencies, executor: async check => {
    const observation = await execute(check)
    return { ...observation, target: supplied.target,
      evidence: observation.evidence.map(item => ({ ...item, target: supplied.target })) }
  } })
  expect(result.verdict).toBe('inconclusive')
})
