import { it, expect } from 'vitest'
import { appendIntake } from '../../lib/dashboard/registry.mjs'
import { queryIndex } from '../../lib/dashboard/query.mjs'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { publicationFixture, publicationChild } from './fixtures/publication.mjs'

it('a registry rebuild cannot erase intake that succeeds while its registry read is paused', async () => {
  const f = publicationFixture()
  let child
  try {
    await appendIntake({ root: f.root, sources: [f.sources[0]] })
    child = publicationChild({ root: f.root, pausePath: f.registryPath })
    await child.ready
    const overlap = await appendIntake({ root: f.root, sources: [f.sources[1]] })
      .catch(error => ({ error: error.message }))
    if (!overlap.error) {
      expect(overlap.status).toBe('indexed')
      expect(queryIndex(f).sources.map(source => source.id)).toEqual(['first', 'second'])
    } else expect(overlap.error).toBe('STORE_BUSY')
    child.release()
    expect(await child.done).toMatchObject({ code: 0, signal: null })
    if (overlap.error) expect((await appendIntake({ root: f.root, sources: [f.sources[1]] })).status).toBe('indexed')
    expect(f.registryIds()).toEqual(['first', 'second'])
    expect(queryIndex(f).sources.map(source => source.id)).toEqual(['first', 'second'])
    expect(queryIndex(f).items.map(item => item.key)).toEqual(['first', 'second'])
    expect(f.sourceBytes()).toEqual(f.originalBytes)
  } finally { await child?.stop(); f.cleanup() }
})

it('CLI rebuild fails fast during intake and succeeds after the intake owner releases', async () => {
  const f = publicationFixture()
  let intake, rebuild, retry
  try {
    await appendIntake({ root: f.root, sources: [f.sources[0]] })
    intake = publicationChild({ operation: 'intake', root: f.root, pausePath: f.registryPath, manifestPath: f.manifestPath })
    await intake.ready
    rebuild = publicationChild({ root: f.root })
    expect(await rebuild.done).toMatchObject({ code: 1, stderr: expect.stringContaining('STORE_BUSY') })
    intake.release()
    expect(await intake.done).toMatchObject({ code: 0 })
    retry = publicationChild({ root: f.root })
    expect(await retry.done).toMatchObject({ code: 0 })
    expect(f.registryIds()).toEqual(['first', 'second'])
    expect(queryIndex(f).sources.map(source => source.id)).toEqual(['first', 'second'])
    expect(f.sourceBytes()).toEqual(f.originalBytes)
  } finally { await intake?.stop(); await rebuild?.stop(); await retry?.stop(); f.cleanup() }
})

it('explicit complete-manifest rebuild coordinates with intake and preserves its replacement semantics', async () => {
  const f = publicationFixture()
  let child, retry
  try {
    await appendIntake({ root: f.root, sources: [f.sources[0]] })
    const registryBytes = readFileSync(f.registryPath, 'utf8')
    writeFileSync(f.manifestPath, JSON.stringify({ schema: 'qa-progress-dashboard-intake/v1', sources: [f.sources[1]] }))
    child = publicationChild({ root: f.root, manifestPath: f.manifestPath, pausePath: f.manifestPath })
    await child.ready
    await expect(appendIntake({ root: f.root, sources: [f.sources[1]] })).rejects.toThrow('STORE_BUSY')
    child.release()
    expect(await child.done).toMatchObject({ code: 0 })
    expect(queryIndex(f).sources.map(source => source.id)).toEqual(['second'])
    expect(readFileSync(f.registryPath, 'utf8')).toBe(registryBytes)
    await appendIntake({ root: f.root, sources: [f.sources[1]] })
    retry = publicationChild({ root: f.root })
    expect(await retry.done).toMatchObject({ code: 0 })
    expect(f.registryIds()).toEqual(['first', 'second'])
    expect(queryIndex(f).sources.map(source => source.id)).toEqual(['first', 'second'])
    expect(f.sourceBytes()).toEqual(f.originalBytes)
  } finally { await child?.stop(); await retry?.stop(); f.cleanup() }
})

it('a failed CLI manifest read releases writer authority for intake and rebuild retry', async () => {
  const f = publicationFixture()
  let failed, retry
  try {
    await appendIntake({ root: f.root, sources: [f.sources[0]] })
    writeFileSync(f.manifestPath, '{')
    failed = publicationChild({ root: f.root, manifestPath: f.manifestPath })
    expect(await failed.done).toMatchObject({ code: 1 })
    expect(queryIndex(f).sources.map(source => source.id)).toEqual(['first'])
    expect((await appendIntake({ root: f.root, sources: [f.sources[1]] })).status).toBe('indexed')
    retry = publicationChild({ root: f.root })
    expect(await retry.done).toMatchObject({ code: 0 })
    expect(queryIndex(f).sources.map(source => source.id)).toEqual(['first', 'second'])
    expect(f.sourceBytes()).toEqual(f.originalBytes)
  } finally { await failed?.stop(); await retry?.stop(); f.cleanup() }
})

it('intake recovers writer authority after a paused CLI writer is killed', async () => {
  const f = publicationFixture()
  let child, retry
  try {
    await appendIntake({ root: f.root, sources: [f.sources[0]] })
    child = publicationChild({ root: f.root, pausePath: f.registryPath })
    await child.ready
    await child.stop()
    expect((await appendIntake({ root: f.root, sources: [f.sources[1]] })).status).toBe('indexed')
    retry = publicationChild({ root: f.root })
    expect(await retry.done).toMatchObject({ code: 0 })
    expect(f.registryIds()).toEqual(['first', 'second'])
    expect(queryIndex(f).sources.map(source => source.id)).toEqual(['first', 'second'])
    expect(f.sourceBytes()).toEqual(f.originalBytes)
  } finally { await child?.stop(); await retry?.stop(); f.cleanup() }
})

it('failed SQLite publication releases CLI writer authority for intake and rebuild retry', async () => {
  const f = publicationFixture()
  let failed, retry
  try {
    await appendIntake({ root: f.root, sources: [f.sources[0]] })
    const blockedDb = join(f.root, 'blocked.sqlite')
    mkdirSync(blockedDb)
    failed = publicationChild({ root: f.root, dbPath: blockedDb })
    expect(await failed.done).toMatchObject({ code: 1, stderr: expect.stringContaining('EISDIR') })
    expect(queryIndex(f).sources.map(source => source.id)).toEqual(['first'])
    expect((await appendIntake({ root: f.root, sources: [f.sources[1]] })).status).toBe('indexed')
    retry = publicationChild({ root: f.root })
    expect(await retry.done).toMatchObject({ code: 0 })
    expect(f.registryIds()).toEqual(['first', 'second'])
    expect(queryIndex(f).sources.map(source => source.id)).toEqual(['first', 'second'])
    expect(f.sourceBytes()).toEqual(f.originalBytes)
  } finally { await failed?.stop(); await retry?.stop(); f.cleanup() }
})
