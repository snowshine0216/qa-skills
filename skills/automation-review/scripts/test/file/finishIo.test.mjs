// Session C's deterministic part, run by the scheduler after the session (SPEC-actions "Clarified in F5"): run.sh file
// for every case of the pre-session fileReady (fake jira-cli on PATH), and a case left without a result is recorded.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { slug } from '../../../../../lib/qa-review/index.mjs'
import { finishFile } from '../../lib/file/finishIo.mjs'
import { PROFILES_DIR } from '../../lib/runstate/loadProfile.mjs'
import { fakeCalls, fakeJira } from './fakeJira.mjs'
import { plantFailProduct, profilesWithJira, runFolder } from './readyFixture.mjs'

const TICKET = { summary: 'Close is missing', description: 'The File menu lists no Close item.', steps: '1. Open\n2. Click File', expected: 'Close listed', actual: 'Close missing', environment: 'Library web', comment: 'Seen again.' }
const since = '2026-11-20T05:00:00Z'
let root
let ctx
const run = (caseId) => runFolder(root, 'afternoon', caseId.split(':')[1])
const result = (caseId) => JSON.parse(readFileSync(join(run(caseId), 'handoff', 'jira', `${slug(caseId)}.result.json`), 'utf8'))
const writeTicket = (caseId) => {
  mkdirSync(join(run(caseId), 'handoff', 'jira'), { recursive: true })
  writeFileSync(join(run(caseId), 'handoff', 'jira', `${slug(caseId)}.ticket.json`), JSON.stringify(TICKET))
}

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-file-finish-')))
  const env = { ...fakeJira(join(root, 'fake'), { FAKE_JIRA_SEARCH: 'miss' }), QA_SKILLS_MAIN_ROOT: root }
  const profilesDir = profilesWithJira(root, PROFILES_DIR, 'afternoon', { project: 'BCIN', issueType: 'Bug' })
  ctx = { dataRoot: root, env, deps: { env, now: () => new Date('2026-11-20T06:00:00Z'), profilesDir } }
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('finishFile', () => {
  it('files every ready case from the ticket the agent wrote; a missing ticket is its own failed result', async () => {
    const a = plantFailProduct(root, { date: '2026-11-18' })
    const b = plantFailProduct(root, { date: '2026-11-17', tc: 'TC2' })
    writeTicket(a)
    expect(await finishFile(ctx, [a, b], { sessionExit: '0', since })).toMatchObject({ exitCode: 0, cases: [{ caseId: a, status: 'filed', settled: false }, { caseId: b, status: 'failed', settled: false }] })
    expect(result(a)).toMatchObject({ status: 'filed', jira: 'BCIN-777' })
    expect(result(b)).toMatchObject({ status: 'failed', reason: expect.stringContaining('.ticket.json') })
    expect(fakeCalls(join(root, 'fake')).map((c) => c.argv[0] === 'curl' ? c.argv.at(-1) : c.argv.slice(0, 2).join(' '))).toEqual(['issue list', 'https://example.atlassian.net/rest/api/3/issue'])
  })

  it('a case run.sh file refuses (not approved) leaves no result: the fire counts it (exit 1)', async () => {
    const a = plantFailProduct(root, { date: '2026-11-18', approved: false })
    expect(await finishFile(ctx, [a], { sessionExit: 'timeout', since })).toMatchObject({ exitCode: 1, cases: [{ caseId: a, settled: true, reason: 'session ended without a result (timeout)' }] })
  })
})
