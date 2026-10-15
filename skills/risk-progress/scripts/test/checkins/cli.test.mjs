import { expect, test } from 'vitest'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { at, setup, request } from '../../../../../lib/q4-workflow/tests/checkins/fixtures.mjs'

const entry = fileURLToPath(new URL('../../run.mjs', import.meta.url))
function invoke(operation, input, root, name) {
  const path = join(root, name + '.json')
  writeFileSync(path, JSON.stringify(input))
  const child = spawnSync(process.execPath, [entry, 'checkin', operation, '--input', path, '--fixture-root', root, '--now', at],
    { cwd: root, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
  expect(child.error).toBeUndefined()
  expect(child.status, child.stderr + child.stdout).toBe(0)
  expect(child.stdout.trim().split('\n')).toHaveLength(1)
  return JSON.parse(child.stdout)
}

test('fresh outside-cwd CLI start/partial answer/continue retain one batch, exact revision and manual fallback', { timeout: 3 * NODE_TIMEOUT_MS + 5000 }, async () => {
  const fixture = await setup()
  // The real CLI resolves fixture-root/records; seed owning APIs into that exact existing store boundary.
  const { createEvidenceStore } = await import('../../../../../lib/q4-workflow/evidence/store.mjs')
  const { recordConcern, recordProgress, reviewRiskEvidence, readRiskEvidence } = await import('../../../../../lib/q4-workflow/risk/workflow.mjs')
  const { concern, progress, source } = await import('../../../../../lib/q4-workflow/tests/risk/fixtures.mjs')
  const store = createEvidenceStore({ fixtureRoot: join(fixture.root, 'records') })
  const events = await recordProgress({ id: 'progress-9', expectedRevision: null, sourceKey: 'cli-progress', actor: 'operator', recordedAt: at,
    facts: progress(), source: source(progress(), at) }, { store })
  await reviewRiskEvidence({ id: events.id, expectedRevision: events.revisionId, revisionId: events.revisionId, digest: events.digest,
    sourceKey: 'cli-progress-review', reviewer: 'reviewer', reviewedAt: at, action: 'accept' }, { store })
  const facts = concern(at)
  const saved = await recordConcern({ id: 'concern-9', expectedRevision: null, sourceKey: 'cli-concern', actor: 'operator', recordedAt: at,
    facts, source: source(facts, at) }, { store })
  await reviewRiskEvidence({ id: saved.id, expectedRevision: saved.revisionId, revisionId: saved.revisionId, digest: saved.digest,
    sourceKey: 'cli-concern-review', reviewer: 'reviewer', reviewedAt: at, action: 'accept' }, { store })
  const selected = await readRiskEvidence('concern-9', { store })
  const first = invoke('start', request(selected, { interrupted: true, answers: [{ key: 'impact', state: 'unknown', reason: 'Unverified impact' }] }), fixture.root, 'start')
  const continued = invoke('continue', request(selected, { sourceKey: 'cli-continue', expectedRevision: first.revisionId,
    resume: { revisionId: first.revisionId, digest: first.snapshotDigest }, answers: [{ key: 'decision', state: 'no-change' }] }), fixture.root, 'continue')
  const repeated = invoke('continue', request(selected, { sourceKey: 'cli-continue', expectedRevision: first.revisionId,
    resume: { revisionId: first.revisionId, digest: first.snapshotDigest }, answers: [{ key: 'decision', state: 'no-change' }] }), fixture.root, 'replay')
  expect(first.snapshot.lifecycle).toBe('interrupted')
  expect(continued.snapshot.answers.impact.state).toBe('unknown')
  expect(continued.snapshot.batch.questions.map(question => question.key)).toEqual(['ownerAction', 'commitment'])
  expect(continued.snapshot.driver.manualFallback).toBe(true)
  expect(repeated.save.replay).toBe(true)
  expect(repeated.revisionId).toBe(continued.revisionId)
})
