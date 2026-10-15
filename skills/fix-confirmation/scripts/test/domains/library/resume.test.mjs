import { expect, test } from 'vitest'
import { mkdtempSync, realpathSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS } from '../../../../../../test-support/childTimeouts.mjs'
import { createEvidenceStore } from '../../../../../../lib/q4-workflow/evidence/store.mjs'
import { runLibraryConfirmation } from '../../../lib/domains/library/workflow.mjs'
import { openControlledBrowser } from '../../../lib/domains/library/driver.mjs'
import { startFixture } from './fixtures/server.mjs'
import { fixtureBundle } from './fixtures/bundle.mjs'

const entry = fileURLToPath(new URL('../../../run.mjs', import.meta.url))
const invoke = (bundle, root) => new Promise(resolve => {
  const input = join(root, 'resume.json')
  writeFileSync(input, JSON.stringify(bundle))
  const child = spawn(process.execPath, [entry, 'library', '--input', input, '--fixture-root', root, '--capture-root', join(root, 'captures')],
    { timeout: NODE_TIMEOUT_MS, env: process.env })
  const output = { stdout: '', stderr: '' }
  child.stdout.on('data', bytes => { output.stdout += bytes })
  child.stderr.on('data', bytes => { output.stderr += bytes })
  child.on('close', code => resolve({ ...output, code }))
})

async function interrupt(fixture, root) {
  const store = createEvidenceStore({ fixtureRoot: join(root, 'records') })
  let session
  const observingStore = { ...store, append: async request => {
    const saved = await store.append(request)
    if (request.sourceKey.endsWith(':check/repro')) await session.close()
    return saved
  } }
  const bundle = fixtureBundle(fixture)
  const result = await runLibraryConfirmation(bundle, { store: observingStore, root: join(root, 'captures'),
    openBrowser: async library => { session = await openControlledBrowser(library); return session } })
  const saved = await store.read(result.workId)
  return { store, saved, bundle: { input: { apiVersion: 'q4-workflow/v1', actor: 'synthetic-operator', permitted: true,
    sourceKey: 'controlled:fresh-process', resume: { workId: saved.id, revisionId: saved.revisionId, digest: saved.digest } }, library: bundle.library } }
}

test('fresh public Library process carries compatible actual repro evidence and preserves attempts and resources', async () => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'fc-library-resume-'))
  const fixture = await startFixture()
  try {
    const { store, saved, bundle } = await interrupt(fixture, root)
    const oldBytes = readFileSync(join(root, 'captures', JSON.parse(saved.snapshot.observations[0].evidence[0].content).image.path))
    const resumed = await invoke(bundle, root)
    expect(resumed.code, resumed.stderr + resumed.stdout).toBe(0)
    const result = JSON.parse(resumed.stdout)
    expect(result).toMatchObject({ workId: saved.id, verdict: 'confirmed', attemptCount: 2 })
    const current = await store.read(saved.id)
    expect(current.snapshot.observations[0].carriedFrom.attemptId).toBe(saved.snapshot.attemptId)
    expect(current.snapshot.attempts.map(item => item.lifecycle)).toEqual(['interrupted', 'completed'])
    expect(current.snapshot.attempts.map(item => item.usage.state)).toEqual(['unknown', 'unknown'])
    expect(readFileSync(join(root, 'captures', JSON.parse(saved.snapshot.observations[0].evidence[0].content).image.path))).toEqual(oldBytes)
  } finally { await fixture.close(); rmSync(root, { recursive: true, force: true }) }
}, NODE_TIMEOUT_MS + 10000)

test('changed authorized action data creates related work and carries no old passes', async () => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'fc-library-related-'))
  const fixture = await startFixture()
  try {
    const { store, saved, bundle } = await interrupt(fixture, root)
    bundle.library.data.filter = 'South'
    bundle.library.authority.data.filter = 'South'
    bundle.input.changes = { checks: fixtureBundle(fixture, { data: bundle.library.data }).input.checks }
    const resumed = await invoke(bundle, root)
    expect(resumed.code, resumed.stderr + resumed.stdout).toBe(0)
    const result = JSON.parse(resumed.stdout)
    expect(result.workId).not.toBe(saved.id)
    expect(result.verdict).toBe('confirmed')
    const current = await store.read(result.workId)
    expect(current.snapshot.observations.every(item => !item.carriedFrom)).toBe(true)
    expect((await store.read(saved.id)).history).toEqual(saved.history)
  } finally { await fixture.close(); rmSync(root, { recursive: true, force: true }) }
}, NODE_TIMEOUT_MS + 10000)

 test('missing retained image cannot carry a prior real-browser pass', async () => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'fc-library-integrity-'))
  const fixture = await startFixture()
  try {
    const { store, saved, bundle } = await interrupt(fixture, root)
    const image = join(root, 'captures', JSON.parse(saved.snapshot.observations[0].evidence[0].content).image.path)
    rmSync(image)
    const resumed = await invoke(bundle, root)
    expect(resumed.code, resumed.stderr + resumed.stdout).toBe(0)
    const current = await store.read(saved.id)
    expect(current.snapshot.observations[0].carriedFrom).toBeUndefined()
    expect(current.snapshot.observations[0].attemptId).not.toBe(saved.snapshot.attemptId)
    expect(current.snapshot.attempts).toHaveLength(2)
  } finally { await fixture.close(); rmSync(root, { recursive: true, force: true }) }
}, NODE_TIMEOUT_MS + 10000)

test('authority loss on saved completed work blocks current closeout instead of inheriting confirmation', async () => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'fc-library-authority-resume-'))
  const fixture = await startFixture()
  try {
    const store = createEvidenceStore({ fixtureRoot: join(root, 'records') })
    const bundle = fixtureBundle(fixture)
    const first = await runLibraryConfirmation(bundle, { store, root: join(root, 'captures') })
    const saved = await store.read(first.workId)
    const resumed = { input: { apiVersion: 'q4-workflow/v1', actor: 'synthetic-operator', permitted: true,
      sourceKey: 'controlled:lost-authority', resume: { workId: saved.id, revisionId: saved.revisionId, digest: saved.digest } },
    library: { ...bundle.library, authority: { ...bundle.library.authority, permitted: false } } }
    const result = await runLibraryConfirmation(resumed, { store, root: join(root, 'captures'),
      openBrowser: async () => { throw new Error('No browser authorized') } })
    expect(result.verdict).toBe('blocked')
    const current = await store.read(saved.id)
    expect(current.snapshot.observations.every(item => item.status === 'blocked' && !item.carriedFrom)).toBe(true)
    expect(current.snapshot.attempts).toHaveLength(2)
  } finally { await fixture.close(); rmSync(root, { recursive: true, force: true }) }
}, 25000)

test('changed actual fixture configuration starts related browser work without carried passes', async () => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'fc-library-target-resume-'))
  const fixture = await startFixture()
  const changed = await startFixture({ mode: 'fail-block' })
  try {
    const { store, saved } = await interrupt(fixture, root)
    const newBundle = fixtureBundle(changed)
    const resumed = await invoke({ library: newBundle.library, input: { apiVersion: 'q4-workflow/v1', actor: 'synthetic-operator',
      permitted: true, sourceKey: 'controlled:changed-configuration', resume: { workId: saved.id, revisionId: saved.revisionId, digest: saved.digest },
      changes: { target: changed.target } } }, root)
    expect(resumed.code, resumed.stderr + resumed.stdout).toBe(0)
    const result = JSON.parse(resumed.stdout)
    expect(result.workId).not.toBe(saved.id)
    expect(result.verdict).toBe('failed')
    const current = await store.read(result.workId)
    expect(current.snapshot.observations.every(item => !item.carriedFrom && item.matchingTarget)).toBe(true)
    expect((await store.read(saved.id)).history).toEqual(saved.history)
  } finally { await fixture.close(); await changed.close(); rmSync(root, { recursive: true, force: true }) }
}, NODE_TIMEOUT_MS + 10000)
