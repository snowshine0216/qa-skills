import { afterEach, expect, it } from 'vitest'
import { mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { captureExecutionFinding } from '../../lib/execution-findings/lifecycle.mjs'
import { readExecutionHandoff, readExecutorHandoff } from '../../lib/execution-findings/resume.mjs'

const roots = []
afterEach(async () => Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))))
const finding = (unitId = 'case-one') => ({ category: 'issue', observation_id: 'save-timeout',
  title: 'Revenue Overview Save timed out', context: unitId === null ? {} : { unit_id: unitId },
  observation: 'Save displayed Document model load timeout.', next_action: 'Dismiss the dialog and retry Save once.' })
async function fixture() {
  const runDir = await mkdtemp(join(tmpdir(), 'qbt-read-recovery-'))
  roots.push(runDir)
  const saved = await captureExecutionFinding({ runDir, finding: finding() })
  const path = join(runDir, saved.record_path.replace(/\.md$/, '.json'))
  return { runDir, path, bytes: await readFile(path, 'utf8') }
}

it('resumes after repairing a failed read without inventing a preserved capture observation', async () => {
  const { runDir, path, bytes } = await fixture()
  await writeFile(path, '{interrupted record')
  const failed = await readExecutionHandoff({ runDir }).catch((error) => error)
  expect(failed.notice).toMatchObject({ paused: true, attempts: 3 })
  await writeFile(path, bytes)
  const resumed = await readExecutorHandoff({ runDir, selected: [{ id: 'case-one' }] })
  expect(resumed.failures).toEqual([])
  expect(resumed.records[0].history).toHaveLength(1)
  expect(resumed.records[0].history[0].observation).toBe('Save displayed Document model load timeout.')
  expect(failed.notice.operation).toBe('read')
  expect(failed.notice.next_action).toContain('retry reading')
  expect(failed.notice.next_action).not.toContain('preserved observation')
})

it.each(['corrupt JSON', 'invalid notice', 'unreadable notice directory'])('holds dispatch when the failure notice is %s', async (condition) => {
  const { runDir, path, bytes } = await fixture()
  await writeFile(path, '{interrupted record')
  await expect(readExecutionHandoff({ runDir })).rejects.toThrow('EXECUTION_FINDINGS_CAPTURE_PAUSED')
  await writeFile(path, bytes)
  const notices = join(runDir, 'control/execution-findings-failures')
  if (condition === 'unreadable notice directory') {
    await rename(notices, `${notices}-saved`)
    await writeFile(notices, 'unreadable notices')
  } else await writeFile(join(notices, 'unknown.json'), condition === 'corrupt JSON' ? '{' : '{}')
  await expect(readExecutorHandoff({ runDir, selected: [{ id: 'case-one' }] }))
    .rejects.toThrow('EXECUTION_FINDINGS_CAPTURE_PAUSED')
  const held = await readExecutionHandoff({ runDir })
  expect(held.failures).toContainEqual(expect.objectContaining({ paused: true, unit_id: 'Unavailable',
    code: 'EXECUTION_FINDINGS_FAILURE_NOTICE_UNREADABLE' }))
  expect(held.failures.find((row) => row.code === 'EXECUTION_FINDINGS_FAILURE_NOTICE_UNREADABLE').next_action)
    .toContain('preserved observations')
})

it.each(['case-one', undefined])('read recovery retains a concurrent failed capture for %s until replay succeeds', async (unitId) => {
  const { runDir, path, bytes } = await fixture()
  await writeFile(path, '{interrupted record')
  await expect(readExecutionHandoff({ runDir, unitId })).rejects.toThrow('EXECUTION_FINDINGS_CAPTURE_PAUSED')
  await writeFile(path, bytes)
  const store = join(runDir, 'execution-findings')
  await rename(store, `${store}-saved`)
  await writeFile(store, 'temporarily unavailable')
  let releaseNotice
  let observedNotice
  const observed = new Promise((resolve) => { observedNotice = resolve })
  const release = new Promise((resolve) => { releaseNotice = resolve })
  const capture = captureExecutionFinding({ runDir, finding: finding(unitId ?? null), onFailure: async () => {
    observedNotice()
    await release
  } }).catch((error) => error)
  await Promise.race([observed, capture.then((error) => { throw error })])
  try {
    await rm(store)
    await rename(`${store}-saved`, store)
    const held = await readExecutionHandoff({ runDir })
    expect(held.failures).toHaveLength(1)
    expect(held.failures[0]).toMatchObject({ operation: 'capture', unit_id: unitId ?? 'Unavailable' })
    await expect(readExecutorHandoff({ runDir, selected: [{ id: 'case-one' }] }))
      .rejects.toThrow('EXECUTION_FINDINGS_CAPTURE_PAUSED')
  } finally { releaseNotice() }
  expect((await capture).notice.operation).toBe('capture')
  await captureExecutionFinding({ runDir, finding: finding(unitId ?? null) })
  expect((await readExecutorHandoff({ runDir, selected: [{ id: 'case-one' }] })).failures).toEqual([])
})

it('preserves an unattributed legacy capture hold and still-corrupt records during read recovery', async () => {
  const { runDir, path } = await fixture()
  await writeFile(path, '{interrupted record')
  await expect(readExecutionHandoff({ runDir })).rejects.toThrow('EXECUTION_FINDINGS_CAPTURE_PAUSED')
  await expect(captureExecutionFinding({ runDir, finding: finding(null) })).rejects.toThrow('EXECUTION_FINDINGS_CAPTURE_PAUSED')
  const dir = join(runDir, 'control/execution-findings-failures')
  const captureName = (await readdir(dir)).find((name) => !name.startsWith('read-'))
  const notice = JSON.parse(await readFile(join(dir, captureName), 'utf8'))
  const { operation, ...legacy } = notice
  await writeFile(join(dir, captureName), JSON.stringify(legacy))
  const held = await readExecutionHandoff({ runDir })
  expect(held.errors).toContainEqual({ category: 'issue', code: 'EXECUTION_FINDINGS_UNREADABLE' })
  expect(held.failures).toHaveLength(2)
  await expect(readExecutorHandoff({ runDir, selected: [{ id: 'case-one' }] }))
    .rejects.toThrow('EXECUTION_FINDINGS_CAPTURE_PAUSED')
  await rm(path)
  const repaired = await readExecutionHandoff({ runDir })
  expect(repaired.failures).toEqual([legacy])
  await expect(readExecutorHandoff({ runDir, selected: [{ id: 'case-one' }] }))
    .rejects.toThrow('EXECUTION_FINDINGS_CAPTURE_PAUSED')
})
