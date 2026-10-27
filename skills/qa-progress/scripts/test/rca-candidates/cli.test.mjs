import { mkdtempSync, realpathSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { expect, test } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { candidateRequest } from '../../lib/rca-candidates/request.mjs'
const entry = resolve(import.meta.dirname, '../../rca-candidates.mjs')
const execute = args => spawnSync(process.execPath, [entry, ...args], {
  encoding: 'utf8', timeout: NODE_TIMEOUT_MS, env: { ...process.env, JIRA_BASE_URL: '', JIRA_EMAIL: '', JIRA_API_TOKEN: '' },
})
// Capture + replay, with the spawn-budget gate's 5s setup headroom.
test('external CLI acquires a paginated bounded package and verified replay works without the package', () => {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'rca-cli-'))
  try {
    const input = { captureId: 'cli-pages', from: '2026-10-07', until: '2026-10-25' }
    const request = join(root, 'request.json'), source = join(root, 'retained.json')
    writeFileSync(request, JSON.stringify(input))
    const issue = (id, resolutiondate) => ({ id, key: `SYN-${id}`, fields: { summary: 'Synthetic CLI candidate', resolutiondate } })
    writeFileSync(source, JSON.stringify({ schema: 'qa-progress-source-package/v1', search: [{ jql: candidateRequest(input).definition.query,
      pages: [{ token: null, response: { issues: [issue('1', '2026-10-06T16:00:00.000Z')], nextPageToken: 'opaque' } },
        { token: 'opaque', response: { issues: [issue('2', '2026-10-24T15:59:59.999Z')] } }] }] }))
    const result = execute(['--input', request, '--fixture-root', root, '--source-package', source])
    expect([0, 3]).toContain(result.status)
    const first = JSON.parse(result.stdout)
    expect(first).toMatchObject({ captureStatus: 'complete', replay: false })
    const snapshot = JSON.parse(readFileSync(join(root, first.snapshot.path)))
    expect(snapshot.items).toHaveLength(2)
    const started = Date.parse(snapshot.observedAt)
    expect(started).toBeGreaterThan(Date.now() - 10000)
    const replay = execute(['--input', request, '--fixture-root', root])
    expect(JSON.parse(replay.stdout)).toMatchObject({ replay: true, snapshot: first.snapshot })
  } finally { rmSync(root, { recursive: true, force: true }) }
}, NODE_TIMEOUT_MS * 2 + 5000)
test('CLI refuses injected clocks and redacts raw parse/source errors', () => {
  const result = execute(['--input', '/absent/private-token=never-print.json', '--observed-at', '2026-10-23T00:00:00Z'])
  expect(result.status).toBe(1)
  expect(result.stdout).not.toContain('never-print')
  expect(JSON.parse(result.stdout).error).toBe('INVALID_OPTIONS')
})
