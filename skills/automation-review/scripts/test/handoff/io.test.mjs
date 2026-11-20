import { afterAll, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { HANDOFF_DIR, appendApprovals, approvalsPath, readApprovals, writeHandoffFiles } from '../../lib/handoff/io.mjs'
import { approval } from './fixtures.mjs'

const roots = []
afterAll(() => roots.forEach((r) => rmSync(r, { recursive: true, force: true })))
const fresh = () => {
  const root = mkdtempSync(join(tmpdir(), 'ar-handoff-io-'))
  roots.push(root)
  return root
}

const CASE = 'synth:2026-11-18:wdio-jenkins:Cluster_WDIO:TC1001_01'
const writeRaw = (root, text) => {
  mkdirSync(dirname(approvalsPath(root)), { recursive: true })
  writeFileSync(approvalsPath(root), text)
}

describe('approvals registry', () => {
  it('lives next to known-issues.json in the data root', () => {
    expect(approvalsPath('/data')).toBe('/data/output/automation-review/registry/approvals.jsonl')
  })

  it('a missing file is no approvals', async () => {
    expect(await readApprovals(fresh())).toMatchObject({ ok: true, exists: false, approvals: [] })
  })

  it('reads one Approval per line, blank lines skipped', async () => {
    const root = fresh()
    writeRaw(root, `${JSON.stringify(approval(CASE, 'diagnose'))}\n\n${JSON.stringify(approval(CASE, 'jira'))}\n`)
    const out = await readApprovals(root)
    expect(out.ok).toBe(true)
    expect(out.approvals.map((a) => a.for)).toEqual(['diagnose', 'jira'])
  })

  it.each([
    ['a line that is not JSON', `${JSON.stringify(approval(CASE, 'diagnose'))}\n{oops\n`, /^approvals\.jsonl:L2: not JSON/],
    ['an invalid record', `${JSON.stringify(approval(CASE, 'deploy'))}\n`, /^approvals\.jsonl:L1: for: must be one of/],
  ])('reports %s with its line (the caller stops before writing)', async (_, text, message) => {
    const root = fresh()
    writeRaw(root, text)
    const out = await readApprovals(root)
    expect(out.ok).toBe(false)
    expect(out.errors.some((e) => message.test(e)), out.errors.join('\n')).toBe(true)
  })

  it('appends validated records atomically with mode 0600, keeping earlier lines', async () => {
    const root = fresh()
    await appendApprovals(root, [approval(CASE, 'diagnose')])
    const out = await appendApprovals(root, [approval(CASE, 'jira'), approval(CASE, 'hand-action')])
    expect(out.ok).toBe(true)
    const lines = readFileSync(approvalsPath(root), 'utf8').trim().split('\n').map((l) => JSON.parse(l).for)
    expect(lines).toEqual(['diagnose', 'jira', 'hand-action'])
    expect(statSync(approvalsPath(root)).mode & 0o777).toBe(0o600)
  })

  it('concurrent appends never lose an approval (data-root registry lock)', async () => {
    const root = fresh()
    const kinds = ['diagnose', 'jira', 'hand-action', 'diagnose', 'jira', 'hand-action']
    await Promise.all(kinds.map((k, i) => appendApprovals(root, [approval(CASE, k, { note: `n${i}` })])))
    const notes = readFileSync(approvalsPath(root), 'utf8').trim().split('\n').map((l) => JSON.parse(l).note).toSorted()
    expect(notes).toEqual(kinds.map((_, i) => `n${i}`))
  })

  it('refuses an invalid record and writes nothing', async () => {
    const root = fresh()
    const out = await appendApprovals(root, [approval(CASE, 'diagnose', { note: '' })])
    expect(out).toMatchObject({ ok: false, errors: [expect.stringMatching(/^approval\[0\]: note/)] })
    expect(existsSync(approvalsPath(root))).toBe(false)
  })
})

describe('writeHandoffFiles', () => {
  const entry = (target, slug, secret = false) => ({ target, slug, packet: { target, slug }, markdown: `# ${target} ${slug}\n`, secret })

  it('writes <target>/<slug>.json + .md and QUEUE.md, every file 0600, replacing an earlier handoff folder', async () => {
    const runDir = fresh()
    mkdirSync(join(runDir, HANDOFF_DIR, 'fix'), { recursive: true })
    writeFileSync(join(runDir, HANDOFF_DIR, 'fix', 'stale.json'), '{}')
    const out = await writeHandoffFiles(runDir, [entry('qa-test', 'A', true), entry('fix', 'B')], '# queue\n')
    expect(out.queuePath).toBe(join(runDir, 'handoff', 'QUEUE.md'))
    expect(JSON.parse(readFileSync(join(runDir, 'handoff/qa-test/A.json'), 'utf8'))).toEqual({ target: 'qa-test', slug: 'A' })
    expect(readFileSync(join(runDir, 'handoff/fix/B.md'), 'utf8')).toBe('# fix B\n')
    expect(readFileSync(join(runDir, 'handoff/QUEUE.md'), 'utf8')).toBe('# queue\n')
    expect(statSync(join(runDir, 'handoff/qa-test/A.md')).mode & 0o777).toBe(0o600)
    expect(existsSync(join(runDir, 'handoff/fix/stale.json'))).toBe(false)
    expect(readFileSync(join(runDir, 'handoff/QUEUE.md'), 'utf8')).toBe('# queue\n')
  })

  it('keeps the run-local action files under jira/ and fix/ byte-identical; stale packets still go (SPEC-actions F3)', async () => {
    const runDir = fresh()
    const kept = {
      'jira/A.result.json': '{"status":"failed","reason":"jira down","at":"2026-11-18T07:00:00Z"}',
      'jira/A.ticket.json': '{"summary":"Grid total wrong"}\n',
      'fix/B.result.json': '{"status":"proposal-only"}',
      'fix/B.plan.md': '# plan\n',
      'fix/B/fix_plan.json': '{"steps":[]}',
      'fix/shot.png': Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2]),
    }
    Object.entries(kept).forEach(([rel, body]) => {
      mkdirSync(join(runDir, HANDOFF_DIR, rel, '..'), { recursive: true })
      writeFileSync(join(runDir, HANDOFF_DIR, rel), body)
    })
    writeFileSync(join(runDir, HANDOFF_DIR, 'fix', 'stale.json'), '{}')
    writeFileSync(join(runDir, HANDOFF_DIR, 'jira', 'stale.md'), '# old packet\n')
    mkdirSync(join(runDir, HANDOFF_DIR, 'diagnose'), { recursive: true })
    writeFileSync(join(runDir, HANDOFF_DIR, 'diagnose', 'old.result.json'), '{}')
    await writeHandoffFiles(runDir, [entry('fix', 'B')], '# queue\n')
    Object.entries(kept).forEach(([rel, body]) => expect(readFileSync(join(runDir, HANDOFF_DIR, rel))).toEqual(Buffer.from(body)))
    expect(readFileSync(join(runDir, 'handoff/fix/B.md'), 'utf8')).toBe('# fix B\n')
    expect(existsSync(join(runDir, 'handoff/fix/stale.json'))).toBe(false)
    expect(existsSync(join(runDir, 'handoff/jira/stale.md'))).toBe(false)
    expect(existsSync(join(runDir, 'handoff/diagnose'))).toBe(false)
  })
})
