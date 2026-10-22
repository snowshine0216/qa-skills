import { afterEach, expect, it } from 'vitest'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { captureExecutionFinding } from '../../lib/execution-findings/lifecycle.mjs'
import { readExecutionFindings } from '../../lib/execution-findings/storage.mjs'

const roots = []
afterEach(async () => { await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))) })
const observed = (region, value) => ({ category: 'issue', title: 'Save timed out', observation_id: region,
  context: { unit_id: 'case-east', mode: 'normal', ...value(region).context },
  object_names: value(region).object_names ?? ['Revenue Overview'],
  ...(region === 'East' ? { steps: ['Open Revenue Overview East.'], actual: 'East save timed out.', evidence: ['east.png'] } : {}) })
const values = [
  ['URL availability word', (region) => ({ context: { url: `https://qa.example/Library/app?availability=unavailable&region=${region}` } })],
  ['URL not observed phrase', (region) => ({ context: { url: `https://qa.example/Library/app?note=not observed&region=${region}` } })],
  ['URL angle markup', (region) => ({ context: { url: `https://qa.example/Library/app?filter=<${region}>` } })],
  ['full object availability word', (region) => ({ object_names: [`Unavailable Inventory ${region}`] })],
  ['full object canonical-looking prefix', (region) => ({ object_names: [`Unavailable — Inventory ${region}`] })],
  ['full object not observed phrase', (region) => ({ object_names: [`Inventory not observed ${region}`] })],
  ['full object angle markup', (region) => ({ object_names: [`<Inventory ${region}>`] })],
]
async function capturePair(value, stableId) {
  const runDir = await mkdtemp(join(tmpdir(), 'qbt-literal-context-'))
  roots.push(runDir)
  const capture = (region) => captureExecutionFinding({ runDir, secrets: [], finding: {
    ...observed(region, value), ...(stableId ? { record_id: 'shared-context' } : {}),
  } })
  const east = await capture('East'), west = await capture('West')
  return { east, west, records: readExecutionFindings(runDir).records }
}
it.each(values)('separates automatic records for observed %s', async (_, value) => {
  const { east, west, records } = await capturePair(value, false)
  expect(east.record_id).not.toBe(west.record_id)
  expect(records).toHaveLength(2)
  const first = records.find((row) => row.record_id === east.record_id)
  const current = records.find((row) => row.record_id === west.record_id)
  expect(first.steps).toEqual(['Open Revenue Overview East.'])
  expect(current.steps).toEqual([])
  expect(current.actual).toBe('Unavailable — not observed yet.')
  expect(first.history[0].context_id).not.toBe(current.history[0].context_id)
})
it.each(values)('resets the stable record recipe for observed %s and preserves its history', async (_, value) => {
  const { east, west, records } = await capturePair(value, true)
  expect(east.record_id).toBe(west.record_id)
  expect(records).toHaveLength(1)
  const [current] = records
  expect(current.steps).toEqual([])
  expect(current.actual).toBe('Unavailable — not observed yet.')
  expect(current.evidence).toEqual([])
  expect(current.history).toHaveLength(2)
  expect(current.history[0].steps).toEqual(['Open Revenue Overview East.'])
  expect(current.history[0].actual).toBe('East save timed out.')
  expect(current.history[0].context_id).not.toBe(current.history[1].context_id)
})
it.each(['Unavailable — not observed yet.', 'Unavailable — exact URL not supplied.', 'not observed', '[REDACTED]', '<url>'])(
  'enriches the unknown URL marker %s while keeping known facts', async (url) => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-placeholder-context-'))
    roots.push(runDir)
    const first = { ...observed('East', () => ({ context: { url, build: 'release-oak' } })), record_id: 'partial' }
    await captureExecutionFinding({ runDir, secrets: [], finding: first })
    expect(readExecutionFindings(runDir).records[0].context_fingerprints).not.toHaveProperty('url')
    await captureExecutionFinding({ runDir, secrets: [], finding: { ...first, observation_id: 'enrich',
      context: { ...first.context, url: 'https://qa.example/Library/app' }, steps: undefined, actual: undefined, evidence: undefined } })
    const [current] = readExecutionFindings(runDir).records
    expect(current.steps).toEqual(['Open Revenue Overview East.'])
    expect(current.actual).toBe('East save timed out.')
    expect(current.context_fingerprints).toHaveProperty('url')
    expect(current.history).toHaveLength(2)
  },
)

it.each(['Unavailable — not observed yet.', 'Unavailable — not present in the historical artifact.',
  'Unavailable — exact object name not supplied', '[REDACTED]'])(
  'enriches the generated object placeholder %s without discarding facts', async (placeholder) => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-object-placeholder-'))
    roots.push(runDir)
    const first = { ...observed('East', () => ({ context: { build: 'release-oak' }, object_names: [placeholder] })), record_id: 'partial' }
    await captureExecutionFinding({ runDir, secrets: [], finding: first })
    expect(readExecutionFindings(runDir).records[0].context_fingerprints).not.toHaveProperty('object_names')
    await captureExecutionFinding({ runDir, secrets: [], finding: { ...first, observation_id: 'enrich',
      object_names: ['Unavailable — Inventory East'], steps: undefined, actual: undefined, evidence: undefined } })
    const [current] = readExecutionFindings(runDir).records
    expect(current.steps).toEqual(['Open Revenue Overview East.'])
    expect(current.actual).toBe('East save timed out.')
    expect(current.context_fingerprints).toHaveProperty('object_names')
    expect(current.history).toHaveLength(2)
  },
)
