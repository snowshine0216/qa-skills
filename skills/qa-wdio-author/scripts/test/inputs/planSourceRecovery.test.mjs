import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readFile, rm, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { consumePlanSource } from '../../lib/inputs/planSource.mjs'
import { frozenBytes, materializedPlan, SOURCE_TEXT } from './fixtures/planSourceRecovery.mjs'

let fixture
beforeEach(async () => { fixture = await materializedPlan() })
afterEach(async () => { await rm(fixture.dir, { recursive: true, force: true }) })

describe('committed plan source recovery when task persistence lags', () => {
  it.each(['changed', 'deleted'])('recovers frozen CASE-01 with a %s original and no task plan_input', async variant => {
    const before = await frozenBytes(fixture)
    if (variant === 'changed') await writeFile(fixture.args.path, 'CASE-02: Different plan.\n')
    else await unlink(fixture.args.path)
    const resumed = await consumePlanSource(fixture.args)
    expect(resumed.errors).toEqual([])
    expect(resumed.text).toBe(SOURCE_TEXT)
    expect(resumed.input).toEqual(fixture.input)
    expect(await frozenBytes(fixture)).toEqual(before)
  })

  it.each(['{broken', 'null', 'false', '{}'])('rejects damaged committed manifest %s without rematerializing', async bytes => {
    await writeFile(fixture.manifest, bytes)
    const before = await frozenBytes(fixture)
    const resumed = await consumePlanSource(fixture.args)
    expect(resumed.errors.length).toBeGreaterThan(0)
    expect(await frozenBytes(fixture)).toEqual(before)
  })

  it.each(['original_snapshot', 'text_path'])('rejects changed %s bytes without replacing evidence', async field => {
    await writeFile(fixture.input[field], 'corrupted frozen bytes')
    const before = await frozenBytes(fixture)
    const resumed = await consumePlanSource(fixture.args)
    expect(resumed.errors.join('\n')).toMatch(/frozen plan source changed/)
    expect(await frozenBytes(fixture)).toEqual(before)
  })

  it.each(['original_snapshot', 'text_path'])('rejects a missing %s instead of refreezing the original', async field => {
    await unlink(fixture.input[field])
    const resumed = await consumePlanSource(fixture.args)
    expect(resumed.errors.length).toBeGreaterThan(0)
    await expect(readFile(fixture.input[field])).rejects.toMatchObject({ code: 'ENOENT' })
  })
})

describe('committed plan source identity validation', () => {
  it.each(['original_path', 'original_snapshot', 'text_path', 'original_sha256', 'text_sha256'])('rejects altered manifest identity %s', async field => {
    const value = field.endsWith('sha256') ? 'not-a-digest' : join(fixture.dir, 'elsewhere.md')
    await writeFile(fixture.manifest, JSON.stringify({ ...fixture.input, [field]: value }))
    const before = await frozenBytes(fixture)
    const resumed = await consumePlanSource(fixture.args)
    expect(resumed.errors.length).toBeGreaterThan(0)
    expect(await frozenBytes(fixture)).toEqual(before)
  })

  it('rejects a different requested source instead of reusing an unrelated run manifest', async () => {
    const path = join(fixture.dir, 'other.md')
    await writeFile(path, SOURCE_TEXT)
    const resumed = await consumePlanSource({ ...fixture.args, path })
    expect(resumed.errors.join('\n')).toMatch(/identity/)
  })

  it('rejects conflicting task and manifest identities', async () => {
    const task = { plan_input: { ...fixture.input, text_sha256: 'a'.repeat(64) } }
    const resumed = await consumePlanSource({ ...fixture.args, task })
    expect(resumed.errors.join('\n')).toMatch(/identity/)
  })
})
