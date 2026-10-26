import { expect, test } from 'vitest'
import { spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NODE_TIMEOUT_MS, BASH_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { firstCapturePackage } from '../collection/fixtures/jira-package.mjs'
import { FIRST_CAPTURE, SOURCES, collectRequest, workspace } from '../collection/fixtures/workspace.mjs'
import { collect } from '../../lib/operations/collect.mjs'
import { liveRequest } from '../../lib/sources/adapters.mjs'
import { createEvidenceStore } from '../../../../../lib/q4-workflow/evidence/store.mjs'

const repository = fileURLToPath(new URL('../../../../../', import.meta.url))
const entrypoint = join(repository, 'skills/qa-progress/scripts/run.mjs')
const bin = join(repository, 'bin/qa-skills')
const lastJson = stdout => JSON.parse(stdout.split('\n').filter(line => line.startsWith('{')).at(-1))

test('registry discovers the skill and self-tests from outside the repository', () => {
  const space = workspace()
  try {
    const child = spawnSync('bash', [bin, 'run', 'qa-progress', '--self-test'],
      { cwd: space.root, encoding: 'utf8', env: { ...process.env, QA_SKILLS_TELEMETRY: 'off' }, timeout: BASH_TIMEOUT_MS })
    expect(child.status).toBe(0)
    expect(lastJson(child.stdout)).toMatchObject({ loaded: true, operations: ['capture-history', 'daily', 'collect', 'status', 'backfill', 'record', 'labels', 'draft-rca', 'review-batch', 'carry-lessons', 'prepare-digest', 'select-goals', 'replay', 'report', 'review-fix', 'confirm-batch', 'confirm'], operationalProof: false })
  } finally { space.cleanup() }
}, BASH_TIMEOUT_MS + 5000)

test('main guard replays a retained package into a temp store and refuses invalid usage with exit 1', () => {
  const space = workspace()
  try {
    const input = join(space.root, 'request.json'), sourcePackage = join(space.root, 'package.json')
    writeFileSync(input, JSON.stringify(collectRequest(FIRST_CAPTURE)))
    writeFileSync(sourcePackage, JSON.stringify(firstCapturePackage()))
    const collected = spawnSync(process.execPath, [entrypoint, 'collect', '--input', input, '--fixture-root', space.store,
      '--source-package', sourcePackage], { cwd: space.root, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(collected.status).toBe(0)
    expect(lastJson(collected.stdout)).toMatchObject({ disposition: 'complete', effects: { externalWrites: 0 } })
    const invalid = spawnSync(process.execPath, [entrypoint, 'publish', '--input', input],
      { cwd: space.root, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(invalid.status).toBe(1)
    expect(lastJson(invalid.stdout)).toMatchObject({ error: 'INVALID_OPERATION', save: { status: 'not-saved' } })
  } finally { space.cleanup() }
}, 2 * NODE_TIMEOUT_MS + 5000)

test('unset live Jira configuration is an unavailable source with an action, never an empty census', async () => {
  const space = workspace()
  try {
    const request = liveRequest(() => { throw new Error('Missing required config: JIRA_BASE_URL') })
    expect(request).toBeNull()
    const store = createEvidenceStore({ fixtureRoot: space.store })
    const result = await collect(collectRequest(FIRST_CAPTURE, { sources: [SOURCES[0]] }), { store, readers: { jira: request } })
    expect(result).toMatchObject({ exitCode: 3, disposition: 'failed' })
    expect(result.inventories[0]).toMatchObject({ status: 'unavailable', currentMatches: null, lastSuccessful: null, members: [] })
    expect(result.gaps[0]).toMatchObject({ code: 'source-unconfigured' })
    expect(result.gaps[0].action).toContain('JIRA_API_TOKEN')
  } finally { space.cleanup() }
})

test('the live adapter refuses every non-read Jira request before any network call', async () => {
  const request = liveRequest(() => ({ baseUrl: 'https://jira.invalid', email: 'reader@example.invalid', token: 'unused' }))
  await expect(request({}, 'PUT', '/rest/api/3/issue/BCIN-1', {})).rejects.toMatchObject({ type: 'WRITE_REFUSED' })
  await expect(request({}, 'POST', '/rest/api/3/issue/BCIN-1/comment', {})).rejects.toMatchObject({ type: 'WRITE_REFUSED' })
})
