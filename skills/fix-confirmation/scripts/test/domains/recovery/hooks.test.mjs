import { expect, test } from 'vitest'
import { runCli } from '../../../lib/domains/confirmation/cli.mjs'
import { runFixConfirmation } from '../../../lib/domains/confirmation/workflow.mjs'
import { input, instant } from '../../../../../../lib/q4-workflow/tests/recovery/fixtures/fc.mjs'

const unavailable = () => { throw Object.assign(new Error('password=synthetic-sensitive'), { code: 'ECONNREFUSED' }) }

test('unavailable first store read returns complete safe unsaved supplied intake without executing checks', async () => {
  const supplied = { ...input(), workId: 'work-unavailable', sourceKey: 'supplied:unavailable',
    questions: ['Oracle still needs review'], effort: { state: 'unknown', reason: 'Historical effort not supplied' } }
  const result = await runFixConfirmation(supplied, { store: { read: unavailable, append: unavailable },
    clock: () => instant, executor: () => { throw new Error('Must not execute without durable intake') } })
  expect(result).toMatchObject({ exitCode: 3, workId: 'work-unavailable', verdict: null,
    save: { status: 'unsaved', verified: false }, storeRead: { status: 'unavailable' },
    export: { schema: 'q4-workflow-evidence/v1', disposition: 'pending-import', id: 'work-unavailable',
      expectedRevision: { state: 'unknown' }, revision: { state: 'unknown' },
      snapshot: { checks: supplied.checks, questions: supplied.questions, target: supplied.target,
        eventTime: { state: 'unknown' }, effort: supplied.effort, usage: { state: 'unknown' }, review: { state: 'pending' } } } })
  expect(result.attemptId).toMatch(/^attempt-/)
  expect(result.export.snapshot.sources).toMatchObject([{ status: 'partial', fieldAuthority: 'Supplied contained facts' }])
  expect(result.capture).toMatchObject({ savedContribution: 0, pendingImport: true })
  expect(JSON.stringify(result)).not.toContain('synthetic-sensitive')
})

test('denied first read of resumed work retains its supplied reference and explicitly unknown saved history', async () => {
  const resume = { workId: 'work-known', revisionId: 'revision-known', digest: '1'.repeat(64) }
  const supplied = { apiVersion: 'q4-workflow/v1', permitted: true, actor: 'fixture-operator',
    sourceKey: 'supplied:resume', resume }
  const denied = () => { throw Object.assign(new Error('authorization=synthetic-sensitive'), { code: 'EACCES' }) }
  const result = await runFixConfirmation(supplied, { store: { read: denied, append: denied }, clock: () => instant,
    executor: () => { throw new Error('Must not execute unread saved work') } })
  expect(result).toMatchObject({ exitCode: 3, error: 'STORE_DENIED', workId: resume.workId,
    save: { status: 'unsaved', verified: false }, storeRead: { status: 'denied' },
    export: { id: resume.workId, expectedRevision: { state: 'unknown', suppliedReference: resume },
      revision: { state: 'unknown' }, snapshot: { resume, attemptId: { state: 'unknown' },
        checks: { state: 'unknown' }, observations: { state: 'unknown' }, attempts: { state: 'unknown' },
        eventTime: { state: 'unknown' }, effort: { state: 'unknown' }, usage: { state: 'unknown' } } } })
  expect(result.export.recordedAt).toBe(instant)
  expect(JSON.stringify(result)).not.toContain('synthetic-sensitive')
})

test('failed intake read keeps supplied facts separate from unread external source and persistence receipts', async () => {
  const supplied = { ...input(), workId: 'work-source-gap' }
  const result = await runFixConfirmation(supplied, { store: { read: unavailable, append: unavailable }, clock: () => instant,
    source: { sourceId: 'external-fixture', read: () => { throw new Error('External source must not be read before durable intake') } },
    executor: () => { throw new Error('Must not execute') } })
  expect(result.export.snapshot.sources).toMatchObject([{ kind: 'supplied', status: 'partial', fieldAuthority: 'Supplied contained facts' },
    { sourceId: 'external-fixture', status: 'not-read', presence: 'unknown' }])
  expect(result.export.snapshot.storeReceipt).toMatchObject({ status: 'unavailable', operation: 'read' })
  expect(result.export.snapshot.eventTime.state).toBe('unknown')
})

test('CLI store construction failure exports only validated sanitized supplied intake with visible failure', async () => {
  const supplied = { ...input(), workId: 'work-cli-unavailable', questions: ['Known pending question'] }
  const result = await runCli(['--input', '/supplied.json'], { clock: () => instant,
    readInput: () => JSON.stringify({ input: supplied, observations: {} }),
    storeFactory: () => { throw Object.assign(new Error('password=synthetic-sensitive'), { code: 'EACCES' }) } })
  expect(result).toMatchObject({ exitCode: 3, error: 'STORE_DENIED', workId: 'work-cli-unavailable',
    save: { status: 'unsaved', verified: false }, storeAccess: { status: 'denied', operation: 'create' },
    export: { id: 'work-cli-unavailable', expectedRevision: { state: 'unknown' }, snapshot: {
      checks: supplied.checks, questions: supplied.questions, observations: [], eventTime: { state: 'unknown' } } } })
  expect(result.storeRead).toBeUndefined()
  expect(JSON.stringify(result)).not.toContain('synthetic-sensitive')
})

test.each([{ permitted: false }, { token: 'synthetic-secret' },
  { raw: { restricted: true, content: 'synthetic-restricted' } }, { scope: { invalid: true } }])('CLI refuses invalid or unsafe intake before fallback export', async change => {
  const result = await runCli(['--input', '/supplied.json'], { clock: () => instant,
    readInput: () => JSON.stringify({ input: { ...input(), ...change }, observations: {} }),
    storeFactory: () => { throw new Error('Factory must not run for rejected intake') } })
  expect(result.exitCode).toBe(1)
  expect(result.export).toBeUndefined()
  expect(JSON.stringify(result)).not.toContain('synthetic-secret')
  expect(JSON.stringify(result)).not.toContain('synthetic-restricted')
})

test('CLI missing supplied adapter keeps dependency status and never fabricates execution evidence', async () => {
  const result = await runCli(['--input', '/supplied.json'], { readInput: () => JSON.stringify({ input: input() }) })
  expect(result).toMatchObject({ exitCode: 2, verdict: null, save: { verified: false } })
  expect(result.export).toBeUndefined()
})
