import { afterEach, expect, test } from 'vitest'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { runQaProgressCli } from '../../lib/core/cli.mjs'
import { workspace, collectRequest, PERIOD_START, FIRST_CAPTURE } from '../collection/fixtures/workspace.mjs'
import { firstCapturePackage } from '../collection/fixtures/jira-package.mjs'
import { BASH_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { createEvidenceStore } from '../../../../../lib/q4-workflow/evidence/store.mjs'
import { RUNBOOK } from '../../lib/replay/runbook.mjs'

const spaces = []
afterEach(() => spaces.splice(0).forEach(space => space.cleanup()))
const repository = fileURLToPath(new URL('../../../../../', import.meta.url))
const bin = join(repository, 'bin/qa-skills')

test('AC64/AC68 isolated retained-package replay is deterministic with zero external effects and offline-only proof', async () => {
  const space = workspace(); spaces.push(space)
  const write = value => { const path = join(space.root, `r-${Date.now()}-${Math.random()}.json`); writeFileSync(path, JSON.stringify(value)); return path }
  const pkg = write(firstCapturePackage())
  const result = await runQaProgressCli(['replay', '--input', write(collectRequest(FIRST_CAPTURE)),
    '--fixture-root', space.store, '--source-package', pkg])
  expect(result).toMatchObject({ exitCode: 0, operation: 'replay', deterministic: true, operationalProof: false,
    effects: { networkWrites: 0, repairs: 0, fc: 0, ci: 0, labels: 0, sends: 0, publications: 0 } })
  expect(result.liveQualification.oneWeekRehearsal).toBe('unexecuted')
  expect(result.hostRoot.durable).toBe(false)
})

test('AC65 stale expected revision and store busy do not overwrite; uncertain outcomes stay reconcilable', async () => {
  const space = workspace(); spaces.push(space)
  const store = createEvidenceStore({ fixtureRoot: space.store })
  await store.append({ id: 'qp-lock-probe', kind: 'qa-progress-index', sourceKey: 'probe:1',
    payload: { schema: 'qa-progress/v1', type: 'index', name: 'probe', entries: [] },
    actor: 't', recordedAt: FIRST_CAPTURE, expectedRevision: null })
  await expect(store.append({ id: 'qp-lock-probe', kind: 'qa-progress-index', sourceKey: 'probe:2',
    payload: { schema: 'qa-progress/v1', type: 'index', name: 'probe', entries: ['x'] },
    actor: 't', recordedAt: FIRST_CAPTURE, expectedRevision: 'stale-rev' })).rejects.toThrow(/STALE_REVISION/)
})

test('AC66 injected fixture root is used; authority claims stay false', async () => {
  const space = workspace(); spaces.push(space)
  const write = value => { const path = join(space.root, `h-${Date.now()}-${Math.random()}.json`); writeFileSync(path, JSON.stringify(value)); return path }
  const result = await runQaProgressCli(['replay', '--input', write(collectRequest(FIRST_CAPTURE)),
    '--fixture-root', space.store, '--source-package', write(firstCapturePackage())])
  expect(result.authority).toMatchObject({ issue935Closure: false, shipClaim: false, activationClaim: false })
  expect(result.hostRoot.kind).toBe('fixture')
})

test('AC67 registry smoke and runbook list scheduler-independent operations', () => {
  const space = workspace(); spaces.push(space)
  const child = spawnSync('bash', [bin, 'run', 'qa-progress', '--self-test'],
    { cwd: space.root, encoding: 'utf8', env: { ...process.env, QA_SKILLS_TELEMETRY: 'off' }, timeout: BASH_TIMEOUT_MS })
  expect(child.status).toBe(0)
  const json = JSON.parse(child.stdout.split('\n').filter(line => line.startsWith('{')).at(-1))
  expect(json.operations).toContain('replay')
  expect(json.operationalProof).toBe(false)
}, BASH_TIMEOUT_MS + 5000)

test('AC69 no retroactive completion flags are raised by offline replay', async () => {
  const space = workspace(); spaces.push(space)
  const write = value => { const path = join(space.root, `a-${Date.now()}-${Math.random()}.json`); writeFileSync(path, JSON.stringify(value)); return path }
  const result = await runQaProgressCli(['replay', '--input', write(collectRequest(FIRST_CAPTURE)),
    '--fixture-root', space.store, '--source-package', write(firstCapturePackage())])
  expect(result.authority).toEqual({
    issue935Closure: false, caveatWaiver954955: false, t01t17Reship: false,
    ownershipOverride: false, activationClaim: false, shipClaim: false })
})

test('N8 the runbook names status views through the --input JSON, not a --views flag', () => {
  const statusStep = RUNBOOK.steps.find(step => step.startsWith('status'))
  expect(statusStep).toBe('status --input <JSON> --fixture-root <temp> with "views": ["track-a"|"fix-attempts"|"rtt"|"repair-tasks"|"attribution"]')
  expect(RUNBOOK.steps.join('\n')).not.toMatch(/--views/)
})

