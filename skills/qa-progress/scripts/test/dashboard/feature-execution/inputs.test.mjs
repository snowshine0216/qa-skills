import { afterEach, expect, it } from 'vitest'
import { nativeInputs } from '../../../lib/dashboard/feature-execution/inputs.mjs'
import { nativeFixture, writeRun } from './fixtures/native.mjs'
const cleanup = []
afterEach(() => cleanup.splice(0).forEach(close => close()))
const reports = entries => entries.filter(entry => entry.kind === 'file' && entry.path.endsWith('test-results.md')).map(entry => entry.path).sort()

it('captures runs under per-platform feature folders and leaves malformed folders out', () => {
  const fixture = nativeFixture(); cleanup.push(fixture.dispose)
  for (const feature of ['BCIN-1140', 'BCIN-1140-web', 'BCIN-1140-iOS', 'BCIN-1140-2', 'notes']) writeRun(fixture.plansRoot, { feature })
  expect(reports(nativeInputs(fixture.plansRoot))).toEqual(['BCIN-1140-web/runs/run-a/test-results.md', 'BCIN-1140/runs/run-a/test-results.md'].sort())
})
