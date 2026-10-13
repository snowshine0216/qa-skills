import { test, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { setup } from '../../../../../lib/q4-workflow/tests/reporting/weekly/fixtures/accepted-preview.mjs'
import { request, supplied, reviewRequest } from '../../../../../lib/q4-workflow/tests/reporting/monthly/fixtures/workflow.mjs'
import { createEvidenceStore } from '../../../../../lib/q4-workflow/evidence/store.mjs'

const bin = fileURLToPath(new URL('../../../../../bin/qa-skills', import.meta.url))
function execute(mode, payload, f, cwd, expected = 0) {
  const path = join(cwd, mode + '.json'); writeFileSync(path, JSON.stringify(payload))
  const child = spawnSync('bash', [bin, 'run', 'monthly-scorecard', mode, '--input', path, '--fixture-root', f.root],
    { cwd, encoding: 'utf8', timeout: NODE_TIMEOUT_MS, env: { ...process.env, QA_SKILLS_QUIET: '1', QA_SKILLS_TELEMETRY: 'off' } })
  expect(child.status, child.stderr + child.stdout).toBe(expected)
  return JSON.parse(child.stdout.trim().split('\n').at(-1))
}
function outside(f) {
  const cwd = join(f.root, 'outside'); mkdirSync(cwd); return cwd
}
function prepareDraft(f, cwd) {
  const checkpoint = execute('start', request(f.inventoryRef), f, cwd), authored = supplied(checkpoint)
  const draft = execute('resume', { apiVersion: 'q4-workflow/v1', permitted: true, id: checkpoint.id,
    expectedRevision: checkpoint.revisionId, sourceKey: 'fixture:fresh:resume', actor: 'fixture-author',
    adoptedAt: '2026-10-16T16:07:00+08:00', authored }, f, cwd)
  return { draft, authored }
}

// Three bounded 20s children (prepare, resume, review), plus 5s headroom.
test('artifact conflict after review keeps its verified durable save and reports output failure without overwriting bytes', async () => {
  const f = await setup()
  try {
    const cwd = outside(f), { draft } = prepareDraft(f, cwd)
    writeFileSync(draft.artifacts.monthly, 'Deliberately conflicting fixture artifact')
    const result = execute('review', reviewRequest(draft, { sourceKey: 'fixture:output-conflict' }), f, cwd, 3)
    expect(result).toMatchObject({ exitCode: 3, error: 'ARTIFACT_CONFLICT', outputStatus: 'failed', save: { status: 'saved', verified: true } })
    expect(readFileSync(draft.artifacts.monthly, 'utf8')).toBe('Deliberately conflicting fixture artifact')
    const store = JSON.parse(readFileSync(join(f.root, 'monthly-fixture.json'), 'utf8'))
    expect(store.history.at(-1).revisionId).toBe(result.save.revisionId)
    expect(store.history.at(-1).snapshot.reviewOperation.action).toBe('accept')
  } finally { f.cleanup() }
}, 65000)

test('changed owner source rejects review before a new event or artifact is published', async () => {
  const f = await setup()
  try {
    const cwd = outside(f), { draft } = prepareDraft(f, cwd), store = createEvidenceStore({ fixtureRoot: f.root })
    const bytes = readFileSync(join(f.root, 'monthly-fixture.json'), 'utf8'), source = await store.read(f.inventoryRef.id)
    await store.append({ id: source.id, kind: source.kind, expectedRevision: source.revisionId, actor: 'fixture-source-owner',
      sourceKey: 'fixture:source-correction', recordedAt: '2026-10-17T09:00:00+08:00',
      payload: { ...source.snapshot, asOf: '2026-10-17T09:00:00+08:00' } })
    const result = execute('review', reviewRequest(draft), f, cwd, 1)
    expect(result).toMatchObject({ error: 'STALE_EVIDENCE', save: { status: 'not-saved', verified: false } })
    expect(readFileSync(join(f.root, 'monthly-fixture.json'), 'utf8')).toBe(bytes)
    expect(result).not.toHaveProperty('artifacts')
  } finally { f.cleanup() }
}, 65000)

// One shared 20s child plus 5s headroom for each single-invocation failure.
test('unavailable writer preserves a typed unsaved pending export instead of a fabricated saved result', async () => {
  const f = await setup()
  try {
    const cwd = outside(f); mkdirSync(join(f.root, '.writer-lock'))
    const result = execute('start', request(f.inventoryRef), f, cwd, 1)
    expect(result).toMatchObject({ error: 'STORE_BUSY', save: { status: 'unsaved', verified: false }, export: { disposition: 'pending-import', kind: 'monthly-report' } })
    expect(existsSync(join(f.root, 'monthly-fixture.json'))).toBe(false)
    expect(result).not.toHaveProperty('artifacts')
  } finally { f.cleanup() }
}, 25000)

test('invalid future cutoff retains input failure with no durable report or published artifacts', async () => {
  const f = await setup()
  try {
    const result = execute('start', { ...request(f.inventoryRef), asOf: '2026-11-01T00:00:00+08:00' }, f, outside(f), 1)
    expect(result).toMatchObject({ error: 'INVALID_PREPARATION_TIME', save: { status: 'not-saved', verified: false } })
    expect(existsSync(join(f.root, 'monthly-fixture.json'))).toBe(false)
    expect(result).not.toHaveProperty('artifacts')
  } finally { f.cleanup() }
}, 25000)
