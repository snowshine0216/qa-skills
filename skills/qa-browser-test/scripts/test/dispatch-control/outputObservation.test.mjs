import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { observeOutput } from '../../lib/dispatch-control/outputObservation.mjs'

const MINUTE_MS = 60_000
const OBSERVED_AT = '2026-08-25T10:00:00.000Z'
const validateScenario = (value) => ({
  valid: ['pass', 'fail', 'blocked', 'out_of_scope'].includes(value?.status),
  value,
})

describe('observeOutput', () => {
  const dirs = []
  const outputPath = () => {
    const dir = mkdtempSync(join(tmpdir(), 'output-observation-'))
    dirs.push(dir)
    return join(dir, 'result.json')
  }

  afterEach(() => dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })))

  it('reports a recently dispatched missing output without consulting other paths', async () => {
    const path = outputPath()
    const result = await observeOutput({
      outputPath: path,
      dispatchedAt: '2026-08-25T09:30:00.000Z',
      observedAt: OBSERVED_AT,
      validate: validateScenario,
    })

    expect(result).toEqual({
      kind: 'missing', outputPath: path, completedAt: null, size: null, mtimeMs: null,
      validation: null,
    })
  })

  it('reports recently modified invalid output as changing', async () => {
    const path = outputPath()
    writeFileSync(path, '{"status":')
    utimesSync(path, new Date(OBSERVED_AT), new Date(Date.parse(OBSERVED_AT) - 5 * MINUTE_MS))

    const result = await observeOutput({ outputPath: path, dispatchedAt: '2026-08-25T09:00:00.000Z', observedAt: OBSERVED_AT, validate: validateScenario })

    expect(result.kind).toBe('changing')
    expect(result.size).toBeGreaterThan(0)
    expect(result.validation).toMatchObject({ valid: false, code: 'RESULT_INVALID' })
  })

  it('reports stable but not-yet-stalled invalid output as invalid', async () => {
    const path = outputPath()
    writeFileSync(path, JSON.stringify({ status: 'garbage' }))
    utimesSync(path, new Date(OBSERVED_AT), new Date(Date.parse(OBSERVED_AT) - 44 * MINUTE_MS))

    const result = await observeOutput({ outputPath: path, dispatchedAt: '2026-08-25T09:00:00.000Z', observedAt: OBSERVED_AT, validate: validateScenario })

    expect(result.kind).toBe('invalid')
    expect(result.validation).toMatchObject({ valid: false, code: 'RESULT_INVALID' })
  })

  it('admits a valid output at its file mtime', async () => {
    const path = outputPath()
    const mtime = new Date('2026-08-25T09:47:30.000Z')
    writeFileSync(path, JSON.stringify({ status: 'pass' }))
    utimesSync(path, mtime, mtime)

    const result = await observeOutput({ outputPath: path, dispatchedAt: '2026-08-25T09:00:00.000Z', observedAt: OBSERVED_AT, validate: validateScenario })

    expect(result.kind).toBe('valid')
    expect(result.completedAt).toBe(mtime.toISOString())
    expect(result.validation).toMatchObject({ valid: true })
  })

  it('stalls exactly 45 minutes after the output path last changed', async () => {
    const path = outputPath()
    writeFileSync(path, '{"status":')
    const mtime = new Date(Date.parse(OBSERVED_AT) - 45 * MINUTE_MS)
    utimesSync(path, mtime, mtime)

    const result = await observeOutput({ outputPath: path, dispatchedAt: '2026-08-25T08:00:00.000Z', observedAt: OBSERVED_AT, validate: validateScenario })

    expect(result.kind).toBe('stalled')
    expect(result.completedAt).toBe(mtime.toISOString())
  })

  it('ages missing output from dispatch time and ignores unrelated evidence', async () => {
    const path = outputPath()
    const result = await observeOutput({ outputPath: path, dispatchedAt: '2026-08-25T09:15:00.000Z', observedAt: OBSERVED_AT, validate: validateScenario })
    expect(result.kind).toBe('stalled')
    expect(result.completedAt).toBe(OBSERVED_AT)
  })
})
