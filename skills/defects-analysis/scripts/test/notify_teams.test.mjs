import { it, expect } from 'vitest'
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { buildNotificationPayload } from '../notify_teams.mjs'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

const SCRIPT = new URL('../notify_teams.mjs', import.meta.url).pathname

it('buildNotificationPayload includes runKey and reportPath', () => {
  const { body } = buildNotificationPayload('BCIN-5809', '/tmp/BCIN-5809_REPORT_FINAL.md', undefined)
  const bodyText = JSON.stringify(body)
  expect(bodyText).toMatch(/Defects Analysis Complete/)
  expect(bodyText).toMatch(/BCIN-5809/)
})

it('stores notification_pending on failure (TEAMS_NOTIFY_SHOULD_FAIL=1)', async () => {
  const parent = await mkdtemp(join(tmpdir(), 'defects-analysis-notify-'))
  const runDir = join(parent, 'BCIN-5809')
  await mkdir(runDir, { recursive: true })
  await writeFile(join(runDir, 'run.json'), '{"notification_pending":null}\n')
  await writeFile(join(runDir, 'task.json'), JSON.stringify({ run_key: 'BCIN-5809' }))
  const finalPath = join(runDir, 'BCIN-5809_REPORT_FINAL.md')
  await writeFile(finalPath, '# Final Report\n')

  const result = spawnSync('node', [SCRIPT, runDir, finalPath], {
    timeout: NODE_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env, TEAMS_NOTIFY_SHOULD_FAIL: '1' },
  })

  expect(result.status).not.toBe(0)
  const run = JSON.parse(await readFile(join(runDir, 'run.json'), 'utf8'))
  expect(run.notification_pending).toBeTruthy()
  expect(run.notification_pending.payload).toBeTruthy()

  await rm(parent, { recursive: true, force: true })
})

it('clears notification_pending on success (TEAMS_NOTIFY_SHOULD_FAIL=0)', async () => {
  const parent = await mkdtemp(join(tmpdir(), 'defects-analysis-notify-'))
  const runDir = join(parent, 'BCIN-5809')
  await mkdir(runDir, { recursive: true })
  await writeFile(
    join(runDir, 'run.json'),
    '{"notification_pending":{"payload":{"run_key":"BCIN-5809"}}}\n',
  )
  await writeFile(join(runDir, 'task.json'), JSON.stringify({ run_key: 'BCIN-5809' }))
  const finalPath = join(runDir, 'BCIN-5809_REPORT_FINAL.md')
  await writeFile(finalPath, '# Final Report\n')

  const result = spawnSync('node', [SCRIPT, runDir, finalPath], {
    timeout: NODE_TIMEOUT_MS,
    encoding: 'utf8',
    env: { ...process.env, TEAMS_NOTIFY_SHOULD_FAIL: '0' },
  })

  expect(result.status).toBe(0)
  const run = JSON.parse(await readFile(join(runDir, 'run.json'), 'utf8'))
  expect(run.notification_pending).toBeNull()

  await rm(parent, { recursive: true, force: true })
})

it('exits 1 when called without required args', () => {
  const result = spawnSync('node', [SCRIPT], { timeout: NODE_TIMEOUT_MS, encoding: 'utf8' })
  expect(result.status).toBe(1)
  expect(result.stderr).toMatch(/Usage:/)
})
