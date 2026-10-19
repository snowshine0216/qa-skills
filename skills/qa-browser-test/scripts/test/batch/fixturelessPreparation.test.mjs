import { afterEach, expect, it, vi } from 'vitest'
import { rmSync } from 'node:fs'
import { prepBatch } from '../../lib/batch/prepBatch.mjs'
import { parseTestProgress } from '../../lib/progress-tracking/parseTestProgress.mjs'
import { deriveLaneSessionName } from '../../lib/browser-session/sessionName.mjs'
import { literalCapabilityFixture } from './literalCapabilityFixture.mjs'
import { fixturelessId, renderFixturelessUnits } from './fixturelessUnitsFixture.mjs'

const roots = []
afterEach(() => {
  roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }))
  vi.unstubAllEnvs()
})

it.each([{ numbers: [3, 4] }, { numbers: [3, 4, 5, 1, 2] }])('prepares canonical fixtureless source order $numbers on assigned lanes', async ({ numbers }) => {
  const fixture = literalCapabilityFixture()
  roots.push(fixture.runDir)
  Object.entries(fixture.env).forEach(([key, value]) => vi.stubEnv(key, value))
  const { text } = renderFixturelessUnits(fixture, numbers)
  expect(parseTestProgress(text).scenarios.map((unit) => unit.fixture)).toEqual(numbers.map(() => '(none)'))
  const result = await prepBatch({ runDir: fixture.runDir, sessionOwnerDir: fixture.runDir })
  expect(result.record.requests.map((request) => request.unit_id)).toEqual(numbers.map(fixturelessId))
  expect(result.record.requests.map((request) => request.lane)).toEqual(numbers.map((n) => deriveLaneSessionName(fixture.runDir, n)))
})
