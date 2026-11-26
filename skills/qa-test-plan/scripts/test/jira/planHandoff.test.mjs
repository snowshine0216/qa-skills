import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { adfToText } from '../../../../../lib/jira/adf.mjs'
import { planGate, runPlanHandoff } from '../../lib/jira/planHandoff.mjs'

const APPROVED = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'approved-plan', 'test-plan.md'), 'utf8')
  .replace('Jira: DEMO-1086', 'Jira: BCIN-1')
const PLAN = (status) => APPROVED.replace('Status: approved', `Status: ${status}`)
const CASES = (APPROVED.match(/^(?:- |#+ )TC-\d+/gm) ?? []).length

const featureDir = ({ status = 'skeleton', briefing = true, frozen = true, name = 'BCIN-1' } = {}) => {
  const dir = join(mkdtempSync(join(tmpdir(), 'plan-')), name)
  mkdirSync(dir)
  writeFileSync(join(dir, 'test-plan.md'), PLAN(status))
  if (briefing) writeFileSync(join(dir, 'briefing.md'), '# brief')
  if (frozen) writeFileSync(join(dir, 'draft.frozen.md'), 'raw')
  return dir
}

const fakeJira = (issue = { key: 'BCIN-1', fields: { customfield_10520: { accountId: 'acc-1', displayName: 'Ana QA' } } }) => {
  const calls = []
  return {
    calls,
    view: async (key) => (calls.push(['view', key]), { ok: true, issue }),
    attach: async (key, file) => (calls.push(['attach', key, file]), { ok: true }),
    comment: async (key, doc) => (calls.push(['comment', key, doc]), { ok: true, id: 'c9' }),
  }
}

describe('planGate', () => {
  const files = { briefing: true, frozen: true }
  it('frozen needs Status: skeleton, briefing.md and draft.frozen.md', () => {
    expect(planGate({ event: 'frozen', status: 'skeleton', files })).toBeNull()
    expect(planGate({ event: 'frozen', status: 'detailed', files })).toMatch(/skeleton stop/)
    expect(planGate({ event: 'frozen', status: 'skeleton', files: { ...files, briefing: false } })).toMatch(/briefing.md/)
    expect(planGate({ event: 'frozen', status: 'skeleton', files: { ...files, frozen: false } })).toMatch(/draft.frozen.md/)
  })
  it('approved needs Status: approved', () => {
    expect(planGate({ event: 'approved', status: 'approved', files })).toBeNull()
    expect(planGate({ event: 'approved', status: 'detailed', files })).toMatch(/Status: approved/)
  })
  it('refuses an unknown event', () => {
    expect(planGate({ event: 'later', status: 'approved', files })).toMatch(/--event/)
  })
})

describe('runPlanHandoff', () => {
  const at = () => new Date(2026, 10, 26, 10, 12)

  it('frozen: attaches the package and comments with the QA owner mentioned', async () => {
    const dir = featureDir()
    const jira = fakeJira()
    const out = await runPlanHandoff({ featureDir: dir, event: 'frozen', jira, now: at })
    expect(out).toMatchObject({ code: 0, result: { status: 'uploaded', key: 'BCIN-1', owner: 'Ana QA', file: 'BCIN-1-qa-plan-frozen-20261126-1012.zip' } })
    expect(jira.calls.map((c) => c[0])).toEqual(['view', 'attach', 'comment'])
    expect(jira.calls[1][2]).toBe(join(dir, 'jira', 'BCIN-1-qa-plan-frozen-20261126-1012.zip'))
    const doc = jira.calls[2][2]
    expect(JSON.stringify(doc)).toContain('"id":"acc-1"')
    expect(adfToText(doc)).toContain(`${CASES} cases`)
  })

  it('frozen with an empty QA Owner still posts, without a mention', async () => {
    const jira = fakeJira({ key: 'BCIN-1', fields: {} })
    const out = await runPlanHandoff({ featureDir: featureDir(), event: 'frozen', jira, now: at })
    expect(out.result).toMatchObject({ status: 'uploaded', owner: null })
    expect(JSON.stringify(jira.calls[2][2])).not.toContain('mention')
  })

  it('approved: attaches and comments without looking up the owner', async () => {
    const jira = fakeJira()
    const out = await runPlanHandoff({ featureDir: featureDir({ status: 'approved' }), event: 'approved', jira, now: at })
    expect(out.result).toMatchObject({ status: 'uploaded', file: 'BCIN-1-qa-plan-approved-20261126-1012.zip' })
    expect(jira.calls.map((c) => c[0])).toEqual(['attach', 'comment'])
  })

  it('a platform folder uploads to the base key', async () => {
    const dir = featureDir({ name: 'BCIN-1-web', status: 'approved' })
    writeFileSync(join(dir, 'test-plan.md'), PLAN('approved').replace('Jira: BCIN-1', 'Jira: <KEY>'))
    const out = await runPlanHandoff({ featureDir: dir, event: 'approved', jira: fakeJira(), now: at })
    expect(out.result.key).toBe('BCIN-1')
  })

  it('a closed gate is exit 2 and touches nothing', async () => {
    const jira = fakeJira()
    const out = await runPlanHandoff({ featureDir: featureDir({ status: 'detailed' }), event: 'approved', jira, now: at })
    expect(out.code).toBe(2)
    expect(out.result.status).toBe('refused')
    expect(jira.calls).toEqual([])
  })

  it('dry run makes no Jira call', async () => {
    const jira = fakeJira()
    const out = await runPlanHandoff({ featureDir: featureDir(), event: 'frozen', jira, now: at, dryRun: true })
    expect(out).toMatchObject({ code: 0, result: { status: 'dry-run', key: 'BCIN-1', files: 3 } })
    expect(jira.calls).toEqual([])
  })

  it('a failed owner lookup is exit 1 and uploads nothing', async () => {
    const jira = { ...fakeJira(), view: async () => ({ ok: false, reason: 'Issue does not exist' }) }
    const out = await runPlanHandoff({ featureDir: featureDir(), event: 'frozen', jira, now: at })
    expect(out).toMatchObject({ code: 1, result: { status: 'failed', step: 'view', reason: 'Issue does not exist' } })
  })

  it('a plan holding a secret is refused and sends nothing', async () => {
    const dir = featureDir()
    writeFileSync(join(dir, 'notes.json'), '{"password":"hunter2"}')
    const jira = fakeJira()
    const out = await runPlanHandoff({ featureDir: dir, event: 'frozen', jira, now: at })
    expect(out).toMatchObject({ code: 2, result: { status: 'refused', secrets: [{ file: 'notes.json' }] } })
    expect(jira.calls.map((c) => c[0])).toEqual(['view'])
  })

  it('a missing plan is refused (exit 2)', async () => {
    const out = await runPlanHandoff({ featureDir: join(tmpdir(), 'no-such-plan'), event: 'approved', jira: fakeJira(), now: at })
    expect(out).toMatchObject({ code: 2, result: { status: 'refused' } })
  })
})
