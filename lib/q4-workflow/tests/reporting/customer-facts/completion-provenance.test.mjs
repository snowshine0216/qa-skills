import { test, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { installation, sha } from './fixtures/installation.mjs'
import { legacySeries } from './fixtures/analytic-facts.mjs'

const prefix = 'lib/q4-workflow/customer-cohorts/clocks/completion/'
const expectedPaths = ['changelog.mjs', 'firstToDone.mjs', 'leadTime.mjs', 'mapping.mjs',
  'parse.mjs', 'timing.mjs', 'timingSchema.mjs'].map(name => prefix + name)
const cutoff = '2026-10-16T16:00:00+08:00'

test('installed analytical provenance binds exactly seven shared completion modules to imported bytes', async () => {
  const f = installation()
  try {
    const { snapshot } = await f.module('lib/q4-workflow/tests/customer-cohorts/fixtures/history.mjs')
    const series = await legacySeries(f, snapshot(), cutoff)
    expect(series.timings[0].durationDays).toBe(31)
    expect(series.sourceFiles.map(row => row.path)).toEqual(expectedPaths)
    for (const row of series.sourceFiles) {
      const bytes = readFileSync(join(f.installed, row.path))
      expect(row.sha256).toBe(sha(bytes))
      expect(row.bytes).toBe(bytes.length)
      expect(row.kind).toBe('file')
    }
  } finally { f.cleanup() }
})

test.each(['empty', 'obsolete prefix', 'missing module', 'wrong hash'])(
  'installed analytical provenance rejects %s bindings', async mode => {
    const f = installation()
    try {
      const { snapshot } = await f.module('lib/q4-workflow/tests/customer-cohorts/fixtures/history.mjs')
      const manifest = mode === 'empty' ? [] : f.manifest.map(row => {
        if (mode === 'obsolete prefix') return { ...row,
          path: row.path.replace(prefix, 'skills/customer-defect-trends/scripts/lib/clock/') }
        return mode === 'wrong hash' && row.path === prefix + 'timing.mjs' ?
          { ...row, sha256: '0'.repeat(64) } : row
      }).filter(row => mode !== 'missing module' || row.path !== prefix + 'parse.mjs')
      await expect(legacySeries({ ...f, manifest }, snapshot(), cutoff))
        .rejects.toThrow('INVALID_COMPLETION_SOURCE_BINDINGS')
    } finally { f.cleanup() }
  })
