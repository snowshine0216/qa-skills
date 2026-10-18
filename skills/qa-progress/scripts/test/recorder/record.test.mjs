import { afterEach, expect, test } from 'vitest'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { runQaProgressCli } from '../../lib/core/cli.mjs'
import { workspace } from '../collection/fixtures/workspace.mjs'
import { event, start, threeTaskDay } from './fixtures/events.mjs'

const spaces = []
afterEach(() => spaces.splice(0).forEach(space => space.cleanup()))
function open() {
  const space = workspace(); spaces.push(space)
  let sequence = 0
  const record = value => { sequence += 1; const path = join(space.root, `event-${sequence}.json`); writeFileSync(path, JSON.stringify(value))
    return runQaProgressCli(['record', '--input', path, '--fixture-root', space.store]) }
  const tasks = async () => (await space.status({ views: ['repair-tasks'], asOf: '2026-10-15T12:00:00+08:00' }))['repair-tasks']
  return { ...space, record, tasks }
}
const recordAll = async (space, events) => { for (const item of events) expect((await space.record(item)).exitCode).toBe(0) }
const task = (view, key) => view.tasks.find(item => item.taskKey === key)

test('AC10 every owner start is saved before work and failed, no-code and interrupted tasks stay in S', async () => {
  const space = open()
  await recordAll(space, threeTaskDay)
  const view = await space.tasks()
  expect(view.started).toEqual({ count: 3, byState: { ended: 1, interrupted: 0, 'in-progress': 2 } })
  expect(task(view, 'GlobalSearch')).toMatchObject({ state: 'ended', disposition: 'no-code', prs: [] })
  expect(task(view, 'ColorThemeDark')).toMatchObject({ state: 'in-progress', interruptions: 1, prs: [] })
  const orphan = await space.record(event('NeverStarted', 'attempt-1', 'attempt-start', 30, { attempt: 1, cause: 'initial' }))
  expect(orphan).toMatchObject({ exitCode: 1, error: 'TASK_NOT_STARTED', save: { status: 'not-saved' } })
})

test('AC11 only evaluation feedback starts a new attempt; commits, reruns and resume do not, and a replacement PR adds no start', async () => {
  const space = open()
  await recordAll(space, threeTaskDay)
  await recordAll(space, [event('LibraryHomePage', 'pr-2', 'pr-link', 40, { repository: 'mstr-kiai/web-dossier', number: 202, relation: 'replacement' }),
    start('ColorThemeRed', 41), event('ColorThemeRed', 'pr-1', 'pr-link', 42, { repository: 'mstr-kiai/web-dossier', number: 201, relation: 'delivers' })])
  const view = await space.tasks()
  expect(task(view, 'LibraryHomePage').attempts).toEqual({ count: 2, causes: ['initial', 'evaluation-feedback'] })
  expect(task(view, 'ColorThemeDark').attempts).toEqual({ count: 1, causes: ['initial'] })
  expect(task(view, 'LibraryHomePage').candidates).toEqual([{ attempt: 1, candidateRevision: 'c0ffee1' }, { attempt: 2, candidateRevision: 'c0ffee2' }])
  expect(task(view, 'LibraryHomePage').prs).toEqual([{ repository: 'mstr-kiai/web-dossier', number: 201, relation: 'delivers' },
    { repository: 'mstr-kiai/web-dossier', number: 202, relation: 'replacement' }])
  expect(view.started.count).toBe(4)
  expect(task(view, 'ColorThemeRed')).toMatchObject({ state: 'in-progress', prs: [{ number: 201 }] })
})

test('AC12 human diagnosis makes co-work even when Grok writes the code; incomplete resume history is unknown', async () => {
  const space = open()
  await recordAll(space, threeTaskDay)
  await recordAll(space, [event('LibraryHomePage', 'attempt-3', 'attempt-start', 50, { attempt: 3, cause: 'evaluation-feedback', sessionId: 's-9' }),
    event('LibraryHomePage', 'session-unassisted', 'session', 51, { sessionId: 's-9', parentSessionId: 's-1', relation: 'child', historyComplete: true })])
  const view = await space.tasks()
  expect(task(view, 'LibraryHomePage')).toMatchObject({ mode: 'co-work', contributions: [{ activity: 'diagnosis', contributor: 'human',
    substantive: true, evidenceRef: 'session:s-1:message:14' }] })
  expect(task(view, 'ColorThemeDark')).toMatchObject({ mode: 'unknown', modeReason: 'incomplete-session-history' })
  expect(task(view, 'GlobalSearch')).toMatchObject({ mode: 'autonomous' })
})

test('AC10 restart replays identical events as no-ops and a busy store yields a pending export with a retry key', async () => {
  const space = open()
  await recordAll(space, threeTaskDay.slice(0, 5))
  const replayed = await space.record(threeTaskDay[4])
  expect(replayed).toMatchObject({ exitCode: 0, save: { status: 'saved', replay: true } })
  expect((await space.tasks()).tasks.find(item => item.taskKey === 'LibraryHomePage').attempts.count).toBe(1)
  mkdirSync(join(space.store, '.writer-lock'))
  const busy = await space.record(threeTaskDay[5])
  expect(busy).toMatchObject({ exitCode: 3, error: 'STORE_BUSY', save: { status: 'not-saved' },
    pendingImport: { retryKey: 'recorder:qa-wdio-fix-jobs:LibraryHomePage:diagnosis-1', event: { kind: 'contribution' } } })
})
