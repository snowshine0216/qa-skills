// Evidence files under output/automation-review/ (SPEC-scorecard-areview §5, T22): the run's report,
// handoff notes, screenshots, summary, run file and session stamps. Never the case files (they hold
// the account password), hand/secrets/ or the qa-test handoff notes. Pure path check, then the
// realpath boundary against a real temp output folder with real symlinks.
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { checkEvidencePath, readEvidenceFile } from '../../lib/ui/evidenceFile.mjs'

const RUN = 'automation-review/afternoon/2026-11-18-17'
const rejected = (relPath) => {
  const result = checkEvidencePath(relPath)
  expect(result.ok).toBe(false)
  return { status: result.status, code: result.code }
}

describe('checkEvidencePath: automation-review/ (pure)', () => {
  it('serves a run\'s report.html, local viewers only', () => {
    expect(checkEvidencePath(`${RUN}/report.html`)).toEqual({ ok: true, root: 'automation-review', rel: `${RUN}/report.html`, localOnly: true })
  })

  it('serves handoff notes, screenshots, the summary, run.json and session stamps', () => {
    ;[`${RUN}/handoff/QUEUE.md`, `${RUN}/handoff/fix/afternoon_x_TC1.md`, `${RUN}/evidence/afternoon_x_TC1/baseline.png`,
      `${RUN}/review-summary.json`, `${RUN}/run.json`, `${RUN}/receipts/session-claude-65226d45.json`]
      .forEach((p) => expect(checkEvidencePath(p)).toEqual({ ok: true, root: 'automation-review', rel: p }))
  })

  it('refuses cases/, hand/secrets/ and handoff/qa-test/*.md in any letter case', () => {
    ;[`${RUN}/cases/afternoon_x_TC1.json`, `${RUN}/cases/notes.md`, `${RUN}/cases/shot.png`, `${RUN}/CASES/a.md`, `${RUN}/Cases/a.png`,
      `${RUN}/hand/secrets/afternoon_x_TC1.json`, `${RUN}/hand/secrets/a.md`, `${RUN}/HAND/Secrets/a.png`,
      `${RUN}/handoff/qa-test/afternoon_x_TC1.md`, `${RUN}/handoff/QA-Test/a.MD`, 'automation-review/cases/2026-11-19/report.html']
      .forEach((p) => expect(rejected(p)).toEqual({ status: 403, code: 'EXCLUDED_PATH' }))
  })

  it('refuses traversal and encoded traversal into the excluded folders before any rule', () => {
    expect(rejected(`${RUN}/handoff/../cases/afternoon_x_TC1.json`)).toEqual({ status: 403, code: 'TRAVERSAL' })
    expect(rejected(`${RUN}/evidence/../../2026-11-19/cases/a.md`)).toEqual({ status: 403, code: 'TRAVERSAL' })
    expect(rejected(`${RUN}/%2e%2e/cases/a.md`)).toEqual({ status: 403, code: 'ENCODED_PATH' })
    expect(rejected(`${RUN}/cases%2Fa.md`)).toEqual({ status: 403, code: 'ENCODED_PATH' })
    expect(rejected(`${RUN}/hand\\secrets\\a.md`)).toEqual({ status: 403, code: 'BACKSLASH' })
  })

  it('serves a hand check\'s evidence folder: screenshots, step logs, setup log and REPRO.md (SPEC-hand-check F1)', () => {
    ;[`${RUN}/hand/afternoon_x_TC1/attempt-1.png`, `${RUN}/hand/afternoon_x_TC1/attempt-1.json`, `${RUN}/hand/afternoon_x_TC1/setup.log.json`,
      `${RUN}/hand/afternoon_x_TC1/REPRO.md`]
      .forEach((p) => expect(checkEvidencePath(p)).toEqual({ ok: true, root: 'automation-review', rel: p }))
    expect(rejected(`${RUN}/hand/secrets/attempt-1.json`)).toEqual({ status: 403, code: 'EXCLUDED_PATH' })
    expect(rejected(`${RUN}/hand/afternoon_x_TC1/dispatch-1/output.json`)).toEqual({ status: 403, code: 'FILE_NOT_ALLOWED' })
  })

  it('refuses every other JSON: gathered input, judgment, hand outputs, handoff packets, the registry', () => {
    ;[`${RUN}/gathered.json`, `${RUN}/snapshot.json`, `${RUN}/judgment/manifest.json`, `${RUN}/hand/afternoon_x_TC1.json`,
      `${RUN}/handoff/fix/afternoon_x_TC1.json`, `${RUN}/handoff/qa-test/afternoon_x_TC1.json`, 'automation-review/registry/known-issues.json',
      `${RUN}/Run.json`, `${RUN}/sub/review-summary.json`, 'automation-review/afternoon/run.json']
      .forEach((p) => expect(rejected(p)).toEqual({ status: 403, code: 'FILE_NOT_ALLOWED' }))
  })

  it('serves no HTML but a run\'s report.html, and no other root serves HTML', () => {
    ;[`${RUN}/evidence/x.html`, `${RUN}/REPORT.HTML`, `${RUN}/report.htm`, 'automation-review/afternoon/report.html', 'qa-test-run/BCIN-1/report.html',
      `${RUN}/trace/trace.jsonl`, 'automation-review/registry/outcomes.jsonl']
      .forEach((p) => expect(rejected(p)).toEqual({ status: 403, code: 'EXTENSION_NOT_ALLOWED' }))
  })

  it('refuses dot folders such as the profile mutex', () => {
    expect(rejected('automation-review/afternoon/.automation-review-afternoon.mutex.sqlite')).toEqual({ status: 403, code: 'DOT_FILE' })
  })
})

describe('readEvidenceFile: automation-review/ (real temp output folder)', () => {
  let tmp, outputDir
  const run = (...parts) => join(outputDir, 'automation-review', 'afternoon', '2026-11-18-17', ...parts)
  const read = (relPath) => readEvidenceFile({ outputDir, relPath })

  beforeAll(() => {
    tmp = mkdtempSync(join(tmpdir(), 'hs-evidence-areview-'))
    outputDir = join(tmp, 'output')
    ;['cases', 'hand/secrets', 'handoff/qa-test', 'handoff/fix', 'evidence/TC1'].forEach((d) => mkdirSync(run(d), { recursive: true }))
    mkdirSync(join(outputDir, 'automation-review', 'afternoon', '2026-11-19'), { recursive: true })
    writeFileSync(run('report.html'), `<html><body><section id="c1">card</section>${'x'.repeat(3 * 1024 * 1024)}</body></html>`)
    writeFileSync(run('cases', 'c.json'), '{"account":{"password":{"value":"hunter2","secret":true}}}')
    writeFileSync(run('cases', 'c.md'), 'password hunter2')
    writeFileSync(run('hand', 'secrets', 's.json'), '{"password":"hunter2"}')
    writeFileSync(run('handoff', 'qa-test', 'q.md'), 'login tester / hunter2')
    writeFileSync(run('handoff', 'QUEUE.md'), '# Queue')
    writeFileSync(run('evidence', 'TC1', 'shot.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]))
    symlinkSync(run('cases', 'c.md'), run('handoff', 'peek.md'))
    symlinkSync(run('handoff', 'qa-test', 'q.md'), run('handoff', 'fix', 'peek.md'))
    symlinkSync(run('hand', 'secrets', 's.json'), run('handoff', 'secret.md'))
    symlinkSync(run('cases'), run('evidence', 'open'))
    symlinkSync(run('cases', 'c.json'), join(outputDir, 'automation-review', 'afternoon', '2026-11-19', 'report.html'))
    symlinkSync(run('cases', 'c.json'), run('run.json'))
  })
  afterAll(() => rmSync(tmp, { recursive: true, force: true }))

  it('serves the report as text/html past the 2 MB text cap', async () => {
    const res = await read(`${RUN}/report.html`)
    expect(res).toMatchObject({ status: 200, contentType: 'text/html; charset=utf-8' })
    expect(res.body.toString('utf8')).toContain('<section id="c1">card</section>')
  })

  it('serves a handoff note and a screenshot', async () => {
    expect(await read(`${RUN}/handoff/QUEUE.md`)).toMatchObject({ status: 200, contentType: 'text/plain; charset=utf-8' })
    expect(await read(`${RUN}/evidence/TC1/shot.png`)).toMatchObject({ status: 200, contentType: 'image/png' })
  })

  it('refuses the excluded files that exist on disk', async () => {
    for (const p of [`${RUN}/cases/c.json`, `${RUN}/cases/c.md`, `${RUN}/hand/secrets/s.json`, `${RUN}/handoff/qa-test/q.md`, `${RUN}/Cases/c.md`]) {
      expect(await read(p)).toEqual({ status: 403, code: 'EXCLUDED_PATH' })
    }
  })

  it('refuses a symlink whose target is in an excluded folder, whatever it is called', async () => {
    expect(await read(`${RUN}/handoff/peek.md`)).toEqual({ status: 403, code: 'LINK_TARGET_NOT_ALLOWED' })
    expect(await read(`${RUN}/handoff/fix/peek.md`)).toEqual({ status: 403, code: 'LINK_TARGET_NOT_ALLOWED' })
    expect(await read(`${RUN}/handoff/secret.md`)).toEqual({ status: 403, code: 'LINK_TARGET_NOT_ALLOWED' })
    expect(await read('automation-review/afternoon/2026-11-19/report.html')).toEqual({ status: 403, code: 'LINK_TARGET_NOT_ALLOWED' })
    expect(await read(`${RUN}/run.json`)).toEqual({ status: 403, code: 'LINK_TARGET_NOT_ALLOWED' })
  })

  it('refuses a symlinked folder that leads into cases/', async () => {
    expect(await read(`${RUN}/evidence/open/c.md`)).toEqual({ status: 403, code: 'LINK_TARGET_NOT_ALLOWED' })
  })

  it('refuses a report under a relocated automation-review root', async () => {
    const otherOutput = join(tmp, 'other-main', 'output')
    mkdirSync(otherOutput, { recursive: true })
    symlinkSync(join(outputDir, 'automation-review'), join(otherOutput, 'automation-review'))
    const { status, code } = await readEvidenceFile({ outputDir: otherOutput, relPath: `${RUN}/report.html` })
    expect({ status, code }).toEqual({ status: 403, code: 'OUTSIDE_ROOTS' })
  })
})
