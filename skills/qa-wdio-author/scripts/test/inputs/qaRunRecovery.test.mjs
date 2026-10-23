import { afterEach, beforeEach, expect, it } from 'vitest'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { automationRequirementsPath, e2eSuggestionsExtractPath } from '../../lib/contract/paths.mjs'
import { retainedSourceRequirements } from '../../lib/inputs/automationRequirements.mjs'
import { seedQaRun } from './fixtures/qaRun.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const SETUP_HEADROOM_MS = 5000
const TWO_NODE_SPAWN_TEST_TIMEOUT_MS = NODE_TIMEOUT_MS * 2 + SETUP_HEADROOM_MS
const THREE_NODE_SPAWN_TEST_TIMEOUT_MS = NODE_TIMEOUT_MS * 3 + SETUP_HEADROOM_MS

let root
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'qa-author-recovery-')) })
afterEach(() => rmSync(root, { recursive: true, force: true }))
const confirm = request => JSON.parse(execFileSync(process.execPath,
  [fileURLToPath(new URL('./fixtures/qaRunProcess.mjs', import.meta.url)), JSON.stringify(request)],
  { encoding: 'utf8', timeout: NODE_TIMEOUT_MS }))

it('recovers the unchanged selected input after a second-publication failure across process restarts', () => {
  const source = seedQaRun(root)
  const runDir = join(root, 'author')
  const requirementsPath = automationRequirementsPath(runDir)
  mkdirSync(requirementsPath, { recursive: true })
  const first = confirm({ argv: [source.feature, '--qa-run', source.qaRun, '--automation-user', 'eligible'],
    feature: source.feature, mainRoot: root, runDir })
  expect(first.missing.join(' ')).toContain('EISDIR')
  const extract = readFileSync(e2eSuggestionsExtractPath(runDir), 'utf8')
  const obstructed = confirm({ argv: [source.feature, '--resume'], feature: source.feature, runDir, task: first.task })
  expect(obstructed.missing.join(' ')).toContain('EISDIR')
  expect(readFileSync(e2eSuggestionsExtractPath(runDir), 'utf8')).toBe(extract)
  rmSync(requirementsPath, { recursive: true })
  const retry = confirm({ argv: [source.feature, '--resume'], feature: source.feature, runDir, task: first.task })
  expect(retry.missing).toEqual([])
  const requirements = JSON.parse(readFileSync(requirementsPath, 'utf8'))
  expect(retainedSourceRequirements(requirements, [{ id: 'TC-01' }])).toMatchObject({ ok: true })
  expect(readFileSync(e2eSuggestionsExtractPath(runDir), 'utf8')).toBe(extract)
  expect(readFileSync(source.planPath, 'utf8')).toBe(source.plan)
  expect(readFileSync(source.resultsPath, 'utf8')).toBe(source.results)
}, THREE_NODE_SPAWN_TEST_TIMEOUT_MS)

function acceptedInput() {
  const source = seedQaRun(root)
  const runDir = join(root, 'author')
  const first = confirm({ argv: [source.feature, '--qa-run', source.qaRun, '--automation-user', 'eligible'],
    feature: source.feature, runDir })
  expect(first.missing).toEqual([])
  return { source, runDir, task: first.task,
    extract: readFileSync(e2eSuggestionsExtractPath(runDir), 'utf8'),
    requirements: readFileSync(automationRequirementsPath(runDir), 'utf8') }
}
const resume = ({ source, runDir, task }) => confirm({ argv: [source.feature, '--resume'],
  feature: source.feature, runDir, task })

it.each(['missing', 'truncated', 'wrong shape', 'changed requirement'])('repairs %s derived requirements from unchanged approved selection', damage => {
  const state = acceptedInput()
  const path = automationRequirementsPath(state.runDir)
  if (damage === 'missing') rmSync(path)
  else writeFileSync(path, { truncated: '{', 'wrong shape': '{"requirements":null}',
    'changed requirement': state.requirements.replace('operator_request', 'different') }[damage])
  expect(resume(state).missing).toEqual([])
  expect(readFileSync(path, 'utf8')).toBe(state.requirements)
  expect(readFileSync(e2eSuggestionsExtractPath(state.runDir), 'utf8')).toBe(state.extract)
}, TWO_NODE_SPAWN_TEST_TIMEOUT_MS)

it('preserves valid artifact bytes, the original selection, and completed author stages', () => {
  const state = acceptedInput()
  const path = automationRequirementsPath(state.runDir)
  const compact = JSON.stringify(JSON.parse(state.requirements))
  writeFileSync(path, compact)
  writeFileSync(state.source.resultsPath, state.source.results
    .replace('| yes | |', '| yes | tests/wdio/done.spec.js |')
    .replace("| Parent sort comes back after opening an attribute's children | | |",
      "| Parent sort comes back after opening an attribute's children | yes | |"))
  const task = { ...state.task, stages: { author: { status: 'completed' } } }
  const retry = resume({ ...state, task })
  expect(retry.missing).toEqual([])
  expect(retry.task.stages).toEqual(task.stages)
  expect(readFileSync(path, 'utf8')).toBe(compact)
  expect(readFileSync(e2eSuggestionsExtractPath(state.runDir), 'utf8')).toBe(state.extract)
}, TWO_NODE_SPAWN_TEST_TIMEOUT_MS)

it.each([
  ['approval', 'results', '| yes | |', '| [ ] | |', /approval revoked/],
  ['plan approval', 'plan', 'Status: approved', 'Status: detailed', /plan must be approved/],
  ['source case', 'plan', 'The newest object is first', 'Another outcome', /source cases or objects changed/],
  ['source objects', 'plan', '| report | existing |', '| report | to-create |', /source cases or objects changed/],
])('refuses repair after %s changes, without changing human files', (_label, document, before, after, error) => {
  const state = acceptedInput()
  const path = document === 'results' ? state.source.resultsPath : state.source.planPath
  const changed = state.source[document].replace(before, after)
  expect(changed).not.toBe(state.source[document])
  writeFileSync(path, changed)
  rmSync(automationRequirementsPath(state.runDir))
  expect(resume(state).missing.join(' ')).toMatch(error)
  expect(existsSync(automationRequirementsPath(state.runDir))).toBe(false)
  expect(readFileSync(path, 'utf8')).toBe(changed)
  expect(readFileSync(e2eSuggestionsExtractPath(state.runDir), 'utf8')).toBe(state.extract)
}, TWO_NODE_SPAWN_TEST_TIMEOUT_MS)

it.each(['missing', 'invalid selection', 'truncated'])('refuses %s source extract rather than selecting different cases on resume', damage => {
  const state = acceptedInput()
  const path = e2eSuggestionsExtractPath(state.runDir)
  if (damage === 'missing') rmSync(path)
  else writeFileSync(path, damage === 'truncated' ? '{' : '{}')
  const retry = resume(state)
  expect(retry.missing.length).toBeGreaterThan(0)
  expect(readFileSync(automationRequirementsPath(state.runDir), 'utf8')).toBe(state.requirements)
  if (damage === 'missing') expect(existsSync(path)).toBe(false)
  else expect(readFileSync(path, 'utf8')).toBe(damage === 'truncated' ? '{' : '{}')
}, TWO_NODE_SPAWN_TEST_TIMEOUT_MS)
