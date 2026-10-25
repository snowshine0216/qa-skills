import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { inspectSource } from '../../../../../test-support/functional-size-gate.mjs'
const root = new URL('../../../../../', import.meta.url)
const owned = [
  'skills/qa-progress/scripts/lib/daily/assets/daily-report.js',
  'skills/qa-progress/scripts/lib/daily/feature.mjs',
  'skills/qa-progress/scripts/lib/sources/qa-plans-adapter.mjs',
  'skills/qa-progress/scripts/lib/core/cli.mjs',
  'skills/qa-progress/scripts/test/daily/feature.test.mjs',
  'skills/qa-progress/scripts/test/daily/feature-metrics.test.mjs',
  'skills/qa-progress/scripts/test/daily/fixtures/feature.mjs',
  'skills/qa-progress/scripts/test/daily/reporter-docs.test.mjs',
  'skills/qa-progress/scripts/lib/daily/normalize.mjs',
  'skills/qa-progress/scripts/lib/daily/collect.mjs',
  'skills/qa-progress/scripts/lib/daily/confirmation.mjs',
  'skills/qa-progress/scripts/lib/daily/run.mjs',
  'skills/qa-progress/scripts/test/daily/preservation.test.mjs',
  'skills/qa-progress/scripts/test/daily/fixtures/preservation.mjs',
  'skills/qa-progress/scripts/test/daily/backlog-link.test.mjs',
  'skills/qa-progress/scripts/lib/confirm/batch.mjs',
  'skills/qa-progress/scripts/lib/confirm/batch-publication.mjs',
  'skills/qa-progress/scripts/test/daily/precision.test.mjs',
  'skills/qa-progress/scripts/test/daily/provider-time.test.mjs',
  'skills/qa-progress/scripts/test/daily/functional-size.test.mjs',
  'skills/qa-progress/scripts/test/daily/fixtures/cli.mjs',
  'skills/qa-progress/scripts/test/confirm/batch-publication.test.mjs',
  'skills/qa-progress/scripts/test/confirm/fixtures/batch-interleaving.mjs',
]
test.each(owned)('repair source obeys the 200-line module and 50-line function limits: %s', path => {
  expect(inspectSource(path, readFileSync(new URL(path, root), 'utf8')).violations).toEqual([])
})
