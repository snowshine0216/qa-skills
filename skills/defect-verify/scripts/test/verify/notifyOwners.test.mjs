// V4.2-V4.5: notify-owners builds one Teams card from the runs whose apply.json awaits the owner.
import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { awaitingDefectOf, NOTIFY_FILE, runNotifyOwners } from '../../lib/verify/notifyOwners.mjs'
import { runVerify } from '../../lib/verify/cli.mjs'
import { estimatePayloadSize, MAX_PAYLOAD_BYTES } from '../../../../../lib/teams/client.mjs'

const ROOT = '/main/output/defect-verify'
const A = `${ROOT}/BCIN-1/20261130T0900Z-claude`
const B = `${ROOT}/BCIN-2/20261130T0901Z-claude`
const HOOK = 'https://example.webhook.office.com/hook'
const ENV = { TEAMS_WEBHOOK_URL: HOOK, JIRA_BASE_URL: 'https://jira.example.com/', DEFECT_VERIFY_TEAMS_NOTIFY: 'true' }

const awaiting = { key: 'BCIN-1', verdict: 'pass', outcome: 'applied', transition: null, awaiting_owner: true }
const FILES = {
  [`${A}/apply.json`]: awaiting,
  [`${A}/ticket.json`]: { key: 'BCIN-1', summary: 'Grid totals wrong' },
  [`${A}/owner.json`]: { accountId: 'q1', displayName: 'Quinn QA', email: 'quinn@example.com', source: 'qa-owner' },
  [`${A}/inclusion.json`]: { nextAction: 'VERIFY', target: { env: 'PQ2SM', container: '11.6.1200.0162' } },
  [`${B}/apply.json`]: { key: 'BCIN-2', verdict: 'failed', outcome: 'applied' },
}

const depsOf = ({ files = FILES, env = ENV, post } = {}) => {
  const posts = []
  const written = []
  return {
    posts, written, env,
    now: () => new Date('2026-11-30T10:00:00.000Z'),
    readJson: (p) => {
      if (!Object.hasOwn(files, p)) throw new Error(`ENOENT ${p}`)
      return files[p]
    },
    writeJson: (p, v) => { written.push({ path: p, value: v }) },
    postTeams: post ?? (async (url, payload) => { posts.push({ url, payload }) }),
  }
}

const cardOf = (payload) => payload.attachments[0].content

const BIG_KEYS = Array.from({ length: 40 }, (_, i) => `BCIN-${100 + i}`)
const bigDir = (k) => `${ROOT}/${k}/20261130T0900Z-claude`
const bigFiles = Object.fromEntries(BIG_KEYS.flatMap((k) => [
  [`${bigDir(k)}/apply.json`, { ...awaiting, key: k }],
  [`${bigDir(k)}/ticket.json`, { key: k, summary: 'x'.repeat(1000) }],
]))

describe('awaitingDefectOf', () => {
  it('reads key, summary, owner, env and build from the run files', () => {
    const d = depsOf()
    expect(awaitingDefectOf(A, d)).toEqual({
      runDir: A, key: 'BCIN-1', summary: 'Grid totals wrong',
      owner: { displayName: 'Quinn QA', email: 'quinn@example.com' }, env: 'PQ2SM', build: '11.6.1200.0162',
    })
  })
  it('is null unless apply.json has awaiting_owner true', () => {
    expect(awaitingDefectOf(B, depsOf())).toBeNull()
    expect(awaitingDefectOf(`${ROOT}/BCIN-3/20261130T0902Z-claude`, depsOf())).toBeNull()
  })
  it('missing ticket, owner and inclusion files leave nulls', () => {
    const d = depsOf({ files: { [`${A}/apply.json`]: awaiting } })
    expect(awaitingDefectOf(A, d)).toEqual({ runDir: A, key: 'BCIN-1', summary: '', owner: null, env: null, build: null })
  })
})

describe('runNotifyOwners', () => {
  it('posts one card for the awaiting runs and records owner_notified in notify.json', async () => {
    const d = depsOf()
    const res = await runNotifyOwners([A, B], d)
    expect(res.code).toBe(0)
    expect(d.posts).toHaveLength(1)
    expect(d.posts[0].url).toBe(HOOK)
    const card = cardOf(d.posts[0].payload)
    expect(JSON.stringify(card.body)).toContain('[BCIN-1](https://jira.example.com/browse/BCIN-1)')
    expect(JSON.stringify(card.body)).not.toContain('BCIN-2')
    expect(card.msteams.entities[0].mentioned.id).toBe('quinn@example.com')
    expect(d.written).toEqual([{ path: `${A}/${NOTIFY_FILE}`, value: { notified: true, channel: 'teams', at: '2026-11-30T10:00:00.000Z' } }])
    expect(res.stdout).toBe('Notified 1 awaiting-owner defect(s) on Teams: BCIN-1\n')
  })

  it('--dry-run prints the payload JSON and neither posts nor writes', async () => {
    const d = depsOf()
    const res = await runNotifyOwners([A, B, '--dry-run'], d)
    expect(res.code).toBe(0)
    expect(cardOf(JSON.parse(res.stdout)).type).toBe('AdaptiveCard')
    expect(d.posts).toEqual([])
    expect(d.written).toEqual([])
  })

  it('--dry-run works without a webhook', async () => {
    const res = await runNotifyOwners([A, '--dry-run'], depsOf({ env: { JIRA_BASE_URL: 'https://j', DEFECT_VERIFY_TEAMS_NOTIFY: 'true' } }))
    expect(res.code).toBe(0)
    expect(JSON.parse(res.stdout).type).toBe('message')
  })

  it('no webhook: warns, exits 0, posts nothing and records owner_notified 0 (V4.3)', async () => {
    const d = depsOf({ env: { JIRA_BASE_URL: 'https://j', DEFECT_VERIFY_TEAMS_NOTIFY: 'true' } })
    const res = await runNotifyOwners([A], d)
    expect(res.code).toBe(0)
    expect(res.stderr).toMatch(/^defect-verify warning: TEAMS_WEBHOOK_URL is not set/)
    expect(d.posts).toEqual([])
    expect(d.written[0].value).toMatchObject({ notified: false, reason: 'no TEAMS_WEBHOOK_URL' })
  })

  it.each([['unset', undefined], ['false', 'false'], ['empty', ''], ['yes', 'yes']])('Teams notice is off by default (%s): nothing posted or written', async (_n, value) => {
    const { DEFECT_VERIFY_TEAMS_NOTIFY: _on, ...rest } = ENV
    const d = depsOf({ env: value === undefined ? rest : { ...rest, DEFECT_VERIFY_TEAMS_NOTIFY: value } })
    const res = await runNotifyOwners([A], d)
    expect(res).toMatchObject({ code: 0, stdout: 'Teams notice off (set DEFECT_VERIFY_TEAMS_NOTIFY=true to turn it on)\n' })
    expect(d.posts).toEqual([])
    expect(d.written).toEqual([])
  })

  it('a post failure warns, exits 0 and records owner_notified 0', async () => {
    const d = depsOf({ post: async () => { throw new Error('Teams webhook rejected payload (400)') } })
    const res = await runNotifyOwners([A], d)
    expect(res.code).toBe(0)
    expect(res.stderr).toContain('Teams notice not sent: Teams webhook rejected payload (400)')
    expect(d.written[0].value).toMatchObject({ notified: false, reason: 'Teams webhook rejected payload (400)' })
  })

  it('skips a run whose notify.json already says notified, and reports it (idempotent)', async () => {
    const C = `${ROOT}/BCIN-3/20261130T0903Z-claude`
    const files = { ...FILES, [`${A}/notify.json`]: { notified: true, channel: 'teams', at: 'x' }, [`${C}/apply.json`]: { ...awaiting, key: 'BCIN-3' } }
    const d = depsOf({ files })
    const res = await runNotifyOwners([A, C], d)
    expect(res.code).toBe(0)
    expect(d.posts).toHaveLength(1)
    expect(JSON.stringify(cardOf(d.posts[0].payload).body)).not.toContain('BCIN-1')
    expect(d.written.map((w) => w.path)).toEqual([`${C}/${NOTIFY_FILE}`])
    expect(res.stdout).toBe('Already notified (skipped): BCIN-1\nNotified 1 awaiting-owner defect(s) on Teams: BCIN-3\n')
  })

  it('every awaiting run already notified: nothing posted or written', async () => {
    const d = depsOf({ files: { ...FILES, [`${A}/notify.json`]: { notified: true } } })
    const res = await runNotifyOwners([A], d)
    expect(res).toMatchObject({ code: 0, stdout: 'Already notified (skipped): BCIN-1\nNo run awaits its owner; no Teams notice.\n' })
    expect(d.posts).toEqual([])
    expect(d.written).toEqual([])
  })

  it('a run whose earlier notice failed (notified false) is retried', async () => {
    const d = depsOf({ files: { ...FILES, [`${A}/notify.json`]: { notified: false, reason: 'no TEAMS_WEBHOOK_URL' } } })
    await runNotifyOwners([A], d)
    expect(d.posts).toHaveLength(1)
  })

  it('--dry-run reports already-notified runs on stderr so stdout stays the payload JSON', async () => {
    const C = `${ROOT}/BCIN-3/20261130T0903Z-claude`
    const files = { ...FILES, [`${A}/notify.json`]: { notified: true }, [`${C}/apply.json`]: { ...awaiting, key: 'BCIN-3' } }
    const res = await runNotifyOwners([A, C, '--dry-run'], depsOf({ files }))
    expect(JSON.parse(res.stdout).type).toBe('message')
    expect(res.stderr).toBe('Already notified (skipped): BCIN-1\n')
  })

  it('splits into several cards when one would exceed the Teams payload limit, each under it', async () => {
    const d = depsOf({ files: bigFiles })
    const res = await runNotifyOwners(BIG_KEYS.map(bigDir), d)
    expect(res.code).toBe(0)
    expect(d.posts.length).toBeGreaterThan(1)
    for (const p of d.posts) expect(estimatePayloadSize(p.payload)).toBeLessThanOrEqual(MAX_PAYLOAD_BYTES)
    const posted = d.posts.flatMap((p) => BIG_KEYS.filter((k) => JSON.stringify(cardOf(p.payload).body).includes(`[${k}]`)))
    expect(posted).toEqual(BIG_KEYS)
    expect(d.written.every((w) => w.value.notified === true)).toBe(true)
    expect(res.stdout).toBe(`Notified 40 awaiting-owner defect(s) on Teams in ${d.posts.length} cards: ${BIG_KEYS.join(', ')}\n`)
  })

  it('--dry-run prints a JSON array of payloads when the notice needs several cards', async () => {
    const res = await runNotifyOwners([...BIG_KEYS.map(bigDir), '--dry-run'], depsOf({ files: bigFiles }))
    const payloads = JSON.parse(res.stdout)
    expect(Array.isArray(payloads)).toBe(true)
    expect(payloads.length).toBeGreaterThan(1)
    expect(payloads.every((p) => p.type === 'message')).toBe(true)
  })

  it('a single defect too large for any card is not posted: warns and records notified false; the rest still post', async () => {
    const C = `${ROOT}/BCIN-3/20261130T0903Z-claude`
    const files = { ...FILES, [`${C}/apply.json`]: { ...awaiting, key: 'BCIN-3' }, [`${C}/ticket.json`]: { summary: 'y'.repeat(MAX_PAYLOAD_BYTES) } }
    const d = depsOf({ files })
    const res = await runNotifyOwners([A, C], d)
    expect(res.code).toBe(0)
    expect(d.posts).toHaveLength(1)
    expect(JSON.stringify(cardOf(d.posts[0].payload).body)).toContain('[BCIN-1]')
    expect(res.stderr).toContain('Teams notice not sent: card too large')
    expect(d.written.find((w) => w.path.startsWith(C)).value).toMatchObject({ notified: false })
    expect(d.written.find((w) => w.path.startsWith(A)).value).toMatchObject({ notified: true })
  })

  it('no awaiting run: nothing posted', async () => {
    const d = depsOf()
    const res = await runNotifyOwners([B], d)
    expect(res).toMatchObject({ code: 0, stdout: 'No run awaits its owner; no Teams notice.\n' })
    expect(d.posts).toEqual([])
  })

  it('a webhook passed as an argument is not a run folder (usage error, exit 1)', async () => {
    expect((await runNotifyOwners([], depsOf())).code).toBe(1)
    const res = await runNotifyOwners([HOOK], depsOf())
    expect(res.code).toBe(1)
    expect(res.stderr).toContain('not a defect-verify run folder')
  })

  it('refreshes each notified run\'s metrics when deps.metrics is given', async () => {
    const refreshed = []
    const d = { ...depsOf(), refreshMetrics: async (runDir) => { refreshed.push(runDir); return '' } }
    await runNotifyOwners([A, B], d)
    expect(refreshed).toEqual([A])
  })

  it('is wired into runVerify as notify-owners', async () => {
    const res = await runVerify(['notify-owners', A, '--dry-run'], depsOf())
    expect(res.code).toBe(0)
    expect(JSON.parse(res.stdout).type).toBe('message')
  })
})

describe('run.sh notify-owners (subprocess)', () => {
  it('--dry-run on a real run folder prints the card payload, writes nothing and exits 0', () => {
    const runDir = join(mkdtempSync(join(tmpdir(), 'dv-notify-')), 'output', 'defect-verify', 'BCIN-9', '20261130T0900Z-claude')
    mkdirSync(runDir, { recursive: true })
    writeFileSync(join(runDir, 'apply.json'), JSON.stringify({ key: 'BCIN-9', verdict: 'pass', outcome: 'applied', awaiting_owner: true }))
    writeFileSync(join(runDir, 'owner.json'), JSON.stringify({ accountId: 'a', displayName: 'Quinn QA', source: 'qa-owner' }))
    const res = spawnSync('bash', ['scripts/run.sh', 'notify-owners', runDir, '--dry-run'], {
      cwd: resolve(import.meta.dirname, '..', '..', '..'), encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
      env: { ...process.env, DEFECT_VERIFY_TEAMS_NOTIFY: 'true' },
    })
    expect(res.status).toBe(0)
    expect(res.stdout).toContain('Quinn QA')
    expect(JSON.parse(res.stdout).type).toBe('message')
    expect(existsSync(join(runDir, 'notify.json'))).toBe(false)
  })
})
