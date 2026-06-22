import { describe, test, expect } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { formatMarkdown, formatJson, writeReport } from '../src/report.mjs'

const report = {
  runId: 'run-123',
  baseUrl: 'https://host/MicroStrategyLibrary',
  startedAt: '2026-06-19T00:00:00.000Z',
  finishedAt: '2026-06-19T00:10:00.000Z',
  aborted: true,
  reason: 'error rate 12.0% > 10%',
  overall: {
    count: 1000,
    wallMs: 60000,
    rps: 16.6,
    byStatus: { 202: 880, 500: 120 },
    errorRate: 0.12,
    latency: { min: 5, mean: 50, p50: 40, p90: 120, p95: 200, p99: 900, max: 3000 },
  },
  perStage: [{ name: 'smoke', concurrency: 5, count: 100 }],
}

describe('formatMarkdown', () => {
  test('includes headline metrics and the abort reason', () => {
    const md = formatMarkdown(report)
    expect(md).toContain('run-123')
    expect(md).toContain('1000') // request count
    expect(md).toContain('p99')
    expect(md).toContain('900') // p99 value
    expect(md).toMatch(/abort/i)
    expect(md).toContain('error rate 12.0% > 10%')
  })

  test('reports a per-status breakdown', () => {
    const md = formatMarkdown(report)
    expect(md).toContain('202')
    expect(md).toContain('500')
  })
})

describe('formatJson', () => {
  test('round-trips to the same object', () => {
    expect(JSON.parse(formatJson(report))).toEqual(report)
  })
})

describe('writeReport', () => {
  test('writes report.md and report.json into the run dir', () => {
    const dir = mkdtempSync(join(tmpdir(), 'lt-report-'))
    try {
      const paths = writeReport(dir, report)
      expect(readFileSync(paths.md, 'utf8')).toContain('run-123')
      expect(JSON.parse(readFileSync(paths.json, 'utf8')).runId).toBe('run-123')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
