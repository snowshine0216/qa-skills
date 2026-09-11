import { afterEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { overlayCohortCensus, readDeliveryCalendar } from '../../lib/projection/deliveryCalendar.mjs'

const dirs = []
const tempRoot = () => {
  const dir = mkdtempSync(join(tmpdir(), 'cdt-delivery-calendar-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const writeJson = (path, value) => {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`)
}

const feature = (featureKey, count) => ({ featureKey, count })

describe('readDeliveryCalendar', () => {
  it('returns empty maps for an empty or missing directory', async () => {
    const root = tempRoot()
    expect(await readDeliveryCalendar(join(root, 'missing'))).toEqual({
      featuresByCalendar: {},
      churnByCalendar: {},
    })
    expect(await readDeliveryCalendar(join(root, 'empty'))).toEqual({
      featuresByCalendar: {},
      churnByCalendar: {},
    })
    mkdirSync(join(root, 'empty'))
    expect(await readDeliveryCalendar(join(root, 'empty'))).toEqual({
      featuresByCalendar: {},
      churnByCalendar: {},
    })
    expect(await readDeliveryCalendar('')).toEqual({
      featuresByCalendar: {},
      churnByCalendar: {},
    })
    expect(await readDeliveryCalendar()).toEqual({
      featuresByCalendar: {},
      churnByCalendar: {},
    })
  })

  it('counts features per index-YY.MM.json and ignores other names', async () => {
    const indexDir = join(tempRoot(), 'index')
    writeJson(join(indexDir, 'index-25.12.json'), {
      release: '25.12',
      featureCount: 409,
      features: [feature('FEAT-1', 100), feature('FEAT-2', 200)],
    })
    writeJson(join(indexDir, 'index-26.09.json'), {
      release: '26.09',
      features: [feature('FEAT-3', 7)],
    })
    writeJson(join(indexDir, 'index.json'), {
      features: [feature('SKIP-1', 1), feature('SKIP-2', 1)],
    })
    writeJson(join(indexDir, 'index-25.12.01.json'), {
      features: [feature('PATCH-1', 1)],
    })
    writeJson(join(indexDir, 'notes.json'), {
      features: [feature('NOTE-1', 1)],
    })
    const result = await readDeliveryCalendar(indexDir)
    expect(result.featuresByCalendar['25.12']).toBe(2)
    expect(result.featuresByCalendar['26.09']).toBe(1)
    expect(result.featuresByCalendar).toEqual({ '25.12': 2, '26.09': 1 })
  })

  it('falls back to numeric featureCount when features is missing', async () => {
    const indexDir = join(tempRoot(), 'index')
    writeJson(join(indexDir, 'index-26.01.json'), {
      release: '26.01',
      featureCount: 4,
    })
    writeJson(join(indexDir, 'index-26.02.json'), {
      release: '26.02',
      featureCount: 9,
      features: [],
    })
    const result = await readDeliveryCalendar(indexDir)
    expect(result.featuresByCalendar['26.01']).toBe(4)
    expect(result.featuresByCalendar['26.02']).toBe(0)
  })

  it('never fabricates churnLoc numbers', async () => {
    const indexDir = join(tempRoot(), 'index')
    writeJson(join(indexDir, 'index-25.12.json'), {
      release: '25.12',
      features: [feature('FEAT-1', 100), feature('FEAT-2', 200)],
      churnLoc: 9999,
    })
    const result = await readDeliveryCalendar(indexDir)
    expect(result.churnByCalendar).toEqual({})
    expect(Object.values(result.churnByCalendar).every((value) => value == null)).toBe(true)
  })

  it('does not mutate planted files or read outside indexDir', async () => {
    const root = tempRoot()
    const indexDir = join(root, 'index')
    const plantedPath = join(indexDir, 'index-25.12.json')
    const planted = {
      release: '25.12',
      features: [feature('FEAT-1', 100), feature('FEAT-2', 200)],
    }
    writeJson(plantedPath, planted)
    writeJson(join(root, 'index-25.12.json'), {
      features: [feature('OUT-1', 1), feature('OUT-2', 1), feature('OUT-3', 1)],
    })
    writeJson(join(indexDir, 'nested', 'index-26.01.json'), {
      features: [feature('NEST-1', 1)],
    })
    const before = readFileSync(plantedPath, 'utf8')
    const result = await readDeliveryCalendar(indexDir)
    expect(result.featuresByCalendar).toEqual({ '25.12': 2 })
    expect(result.featuresByCalendar).not.toHaveProperty('26.01')
    expect(readFileSync(plantedPath, 'utf8')).toBe(before)
  })

  it('does not embed a production CQT path', () => {
    const path = join(dirname(fileURLToPath(import.meta.url)), '../../lib/projection/deliveryCalendar.mjs')
    const text = readFileSync(path, 'utf8')
    expect(text).not.toContain('/Users/xuyin/Documents/Repository')
    expect(text).not.toContain('output/customer-defect-trends')
    expect(text).not.toContain('knowledge/sources/cqt-feature-qa')
  })
})

const pr = (number, loc) => (Number.isFinite(loc) ? { number, loc } : { number })

const sidecarOf = (captured, n, loc = 10) => ({
  release: '25.12',
  features: Array.from({ length: n }, (_, i) => ({
    key: `FEAT-${i + 1}`,
    prs: i < captured ? [pr(i + 1, loc)] : [],
  })),
})

describe('overlayCohortCensus', () => {
  it('overrides CQT 18 with a 31-feature 25.12 sidecar', () => {
    const delivery = {
      featuresByCalendar: { '25.12': 18 },
      churnByCalendar: {},
    }
    const overlaid = overlayCohortCensus(delivery, [sidecarOf(0, 31)])
    expect(overlaid.featuresByCalendar['25.12']).toBe(31)
    expect(overlaid.churnByCalendar).not.toHaveProperty('25.12')
    expect(delivery.featuresByCalendar['25.12']).toBe(18)
  })

  it('sets churnByCalendar 25.12 to the captured sum when 16/31 are captured', () => {
    const overlaid = overlayCohortCensus(
      { featuresByCalendar: { '25.12': 18 }, churnByCalendar: {} },
      [sidecarOf(16, 31, 10)],
    )
    expect(overlaid.featuresByCalendar['25.12']).toBe(31)
    expect(overlaid.churnByCalendar['25.12']).toBe(160)
  })

  it('omits 25.12 from churnByCalendar when 15/31 are captured, and does not set 0', () => {
    const overlaid = overlayCohortCensus(
      { featuresByCalendar: { '25.12': 18 }, churnByCalendar: { '25.12': 999 } },
      [sidecarOf(15, 31, 10)],
    )
    expect(overlaid.featuresByCalendar['25.12']).toBe(31)
    expect(overlaid.churnByCalendar).not.toHaveProperty('25.12')
    expect(overlaid.churnByCalendar['25.12']).not.toBe(0)
  })
})

