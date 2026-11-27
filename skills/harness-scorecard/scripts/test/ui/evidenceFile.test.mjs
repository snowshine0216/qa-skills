// Evidence file viewer (SPEC-data-accuracy §4.7): the pure path check, then the realpath boundary
// against a real temp output folder with real symlinks.
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { checkEvidencePath, readEvidenceFile } from '../../lib/ui/evidenceFile.mjs'

const rejected = (relPath) => {
  const result = checkEvidencePath(relPath)
  expect(result.ok).toBe(false)
  return { status: result.status, code: result.code }
}

describe('checkEvidencePath (pure)', () => {
  it('accepts relative paths under qa-test-run and qa-test-plan', () => {
    expect(checkEvidencePath('qa-test-run/BCIN-1/audit/I-01.md')).toEqual({ ok: true, root: 'qa-test-run', rel: 'qa-test-run/BCIN-1/audit/I-01.md' })
    expect(checkEvidencePath('qa-test-plan/BCIN-1/draft.frozen.md')).toEqual({ ok: true, root: 'qa-test-plan', rel: 'qa-test-plan/BCIN-1/draft.frozen.md' })
  })

  it('accepts markdown and images anywhere under the roots, case-insensitively', () => {
    const exts = ['.md', '.png', '.jpg', '.jpeg', '.webp', '.MD', '.PNG', '.JpEg']
    exts.forEach((ext) => expect(checkEvidencePath(`qa-test-run/a/file${ext}`).ok).toBe(true))
    expect(checkEvidencePath('qa-test-run/F/runs/r/evidence/TC-15/step01.png').ok).toBe(true)
  })

  it('accepts JSON only as a session receipt or a plan frozen draft', () => {
    ;['qa-test-run/F/runs/r/receipts/session-claude-abc.json', 'qa-test-plan/BCIN-1/receipts/session-codex-1.json',
      'qa-test-plan/BCIN-1/draft.frozen.json']
      .forEach((p) => expect(checkEvidencePath(p)).toEqual({ ok: true, root: p.split('/')[0], rel: p }))
  })

  it('refuses every other JSON file: run artifacts can hold auth tokens', () => {
    ;['qa-test-run/BCIN-10482/runs/20261107-1002/evidence/TC-15/step01.json', 'qa-test-run/F/postman/collection.json',
      'qa-test-run/BCIN-1/issues.json', 'qa-test-run/F/runs/r/receipts/other.json', 'qa-test-run/F/runs/r/receipts/session-.json',
      'qa-test-run/F/runs/r/session-claude-abc.json', 'qa-test-run/BCIN-1/draft.frozen.json',
      'qa-test-plan/BCIN-1/sub/draft.frozen.json', 'qa-test-plan/bcin-1/draft.frozen.json', 'qa-test-plan/draft.frozen.json',
      'qa-test-run/F/runs/r/receipts/session-a.JSON']
      .forEach((p) => expect(rejected(p)).toEqual({ status: 403, code: 'FILE_NOT_ALLOWED' }))
  })

  // SPEC-unit-details §2.7: a Defect verify run's results, screenshots and session receipt. Its network
  // logs (*.txt) and any other JSON are never served.
  it('defect-verify/: markdown, images and session receipts only', () => {
    ;['defect-verify/BCED-8036/20261118T0604Z-claude/results.md', 'defect-verify/BCED-8036/20261118T0604Z-claude/screenshots/01-TC01.png',
      'defect-verify/BCED-8036/20261118T0604Z-claude/receipts/session-claude-df5ecbea.json']
      .forEach((p) => expect(checkEvidencePath(p)).toEqual({ ok: true, root: 'defect-verify', rel: p }))
    expect(rejected('defect-verify/BCED-8036/20261118T0604Z-claude/tc01-network.txt')).toEqual({ status: 403, code: 'EXTENSION_NOT_ALLOWED' })
    expect(rejected('defect-verify/BCED-8036/20261118T0604Z-claude/receipts/evidence.json')).toEqual({ status: 403, code: 'FILE_NOT_ALLOWED' })
    expect(rejected('defect-verify/BCED-8036/state.json')).toEqual({ status: 403, code: 'FILE_NOT_ALLOWED' })
  })

  // SPEC-unit-details §2.7: an author run's HANDOFF.md, reports and halt notes; never its JSON or logs.
  it('qa-wdio-author/: only a run\'s HANDOFF.md, reports/*.md and halt_*.md (security review 2026-11-18)', () => {
    ;['qa-wdio-author/BCIN-9416/runs/r1/HANDOFF.md', 'qa-wdio-author/BCIN-9416/runs/r1/reports/local-run.md', 'qa-wdio-author/BCIN-9416/runs/r1/halt_plan.md']
      .forEach((p) => expect(checkEvidencePath(p)).toEqual({ ok: true, root: 'qa-wdio-author', rel: p }))
    ;['qa-wdio-author/BCIN-9416/runs/r1/context/user-decisions.md', 'qa-wdio-author/BCIN-9416/runs/r1/work/a/README.md',
      'qa-wdio-author/BCIN-9416/operator-requests/x.md', 'qa-wdio-author/BCIN-9416/runs/r1/reports/deep/x.md', 'qa-wdio-author/HANDOFF.md']
      .forEach((p) => expect(rejected(p)).toEqual({ status: 403, code: 'FILE_NOT_ALLOWED' }))
    expect(rejected('qa-wdio-author/BCIN-9416/runs/r1/task.json')).toEqual({ status: 403, code: 'FILE_NOT_ALLOWED' })
    expect(rejected('qa-wdio-author/BCIN-9416/runs/r1/receipts/session-claude-x.json')).toEqual({ status: 403, code: 'FILE_NOT_ALLOWED' })
    expect(rejected('qa-wdio-author/BCIN-9416/runs/r1/shot.png')).toEqual({ status: 403, code: 'EXTENSION_NOT_ALLOWED' })
    expect(rejected('qa-wdio-author/BCIN-9416/runs/r1/local-run-command.txt')).toEqual({ status: 403, code: 'EXTENSION_NOT_ALLOWED' })
  })

  it('refuses YAML and plain text', () => {
    ;['qa-test-plan/BCIN-1/draft.yaml', 'qa-test-plan/BCIN-1/notes.yml', 'qa-test-run/BCIN-1/notes.txt']
      .forEach((p) => expect(rejected(p)).toEqual({ status: 403, code: 'EXTENSION_NOT_ALLOWED' }))
  })

  it('refuses any path segment that starts with a dot', () => {
    ;['qa-test-run/.env', 'qa-test-run/.git/HEAD.md', 'qa-test-run/BCIN-1/.hidden.png', 'qa-test-run/BCIN-1/.receipts/session-a.json',
      'qa-test-plan/.BCIN-1/draft.frozen.json', 'qa-test-run/...md']
      .forEach((p) => expect(rejected(p)).toEqual({ status: 403, code: 'DOT_FILE' }))
  })

  it('rejects empty and non-string input with 400', () => {
    expect(rejected('')).toEqual({ status: 400, code: 'EMPTY_PATH' })
    expect(rejected(undefined)).toEqual({ status: 400, code: 'EMPTY_PATH' })
    expect(rejected(null)).toEqual({ status: 400, code: 'EMPTY_PATH' })
  })

  it('rejects paths longer than 512 characters with 400', () => {
    const long = `qa-test-run/${'a'.repeat(510)}.md`
    expect(rejected(long)).toEqual({ status: 400, code: 'PATH_TOO_LONG' })
    expect(checkEvidencePath(`qa-test-run/${'a'.repeat(512 - 'qa-test-run/.md'.length)}.md`).ok).toBe(true)
  })

  it('rejects absolute paths', () => {
    expect(rejected('/etc/passwd.txt')).toEqual({ status: 403, code: 'ABSOLUTE_PATH' })
    expect(rejected('/qa-test-run/a.md')).toEqual({ status: 403, code: 'ABSOLUTE_PATH' })
    expect(rejected('C:/qa-test-run/a.md')).toEqual({ status: 403, code: 'ABSOLUTE_PATH' })
    expect(rejected('c:qa-test-run/a.md')).toEqual({ status: 403, code: 'ABSOLUTE_PATH' })
  })

  it('rejects any .. segment', () => {
    expect(rejected('qa-test-run/../secret.md')).toEqual({ status: 403, code: 'TRAVERSAL' })
    expect(rejected('qa-test-run/a/../../secret.md')).toEqual({ status: 403, code: 'TRAVERSAL' })
    expect(rejected('../qa-test-run/a.md')).toEqual({ status: 403, code: 'TRAVERSAL' })
    expect(rejected('qa-test-run/..')).toEqual({ status: 403, code: 'TRAVERSAL' })
  })

  it('rejects . segments', () => {
    expect(rejected('./qa-test-run/a.md')).toEqual({ status: 403, code: 'DOT_SEGMENT' })
    expect(rejected('qa-test-run/./a.md')).toEqual({ status: 403, code: 'DOT_SEGMENT' })
  })

  it('rejects empty segments (double or trailing slash) with 400', () => {
    expect(rejected('qa-test-run//a.md')).toEqual({ status: 400, code: 'EMPTY_SEGMENT' })
    expect(rejected('qa-test-run/a.md/')).toEqual({ status: 400, code: 'EMPTY_SEGMENT' })
  })

  it('rejects backslashes', () => {
    expect(rejected('qa-test-run\\..\\secret.md')).toEqual({ status: 403, code: 'BACKSLASH' })
    expect(rejected('qa-test-run/a\\b.md')).toEqual({ status: 403, code: 'BACKSLASH' })
  })

  it('rejects NUL and other control characters', () => {
    expect(rejected('qa-test-run/a.md\u0000.png')).toEqual({ status: 403, code: 'CONTROL_CHAR' })
    expect(rejected('qa-test-run/a\n.md')).toEqual({ status: 403, code: 'CONTROL_CHAR' })
    expect(rejected('qa-test-run/a\r.md')).toEqual({ status: 403, code: 'CONTROL_CHAR' })
    expect(rejected('qa-test-run/a\t.md')).toEqual({ status: 403, code: 'CONTROL_CHAR' })
    expect(rejected('qa-test-run/a\u007f.md')).toEqual({ status: 403, code: 'CONTROL_CHAR' })
  })

  it('rejects residual percent-encoding left after the single decode (double encoding)', () => {
    expect(rejected('qa-test-run/%2e%2e/secret.md')).toEqual({ status: 403, code: 'ENCODED_PATH' })
    expect(rejected('qa-test-run/..%2Fsecret.md')).toEqual({ status: 403, code: 'ENCODED_PATH' })
    expect(rejected('qa-test-run/a%5c..%5csecret.md')).toEqual({ status: 403, code: 'ENCODED_PATH' })
    expect(rejected('qa-test-run/%00.md')).toEqual({ status: 403, code: 'ENCODED_PATH' })
  })

  it('rejects anything whose first segment is not an allowed root', () => {
    expect(rejected('harness-scorecard/ledger.sqlite.md')).toEqual({ status: 403, code: 'OUTSIDE_ROOTS' })
    expect(rejected('secret.md')).toEqual({ status: 403, code: 'OUTSIDE_ROOTS' })
    expect(rejected('qa-test-runs/a.md')).toEqual({ status: 403, code: 'OUTSIDE_ROOTS' })
    expect(rejected('QA-TEST-RUN/a.md')).toEqual({ status: 403, code: 'OUTSIDE_ROOTS' })
    expect(rejected('qa-test-run.md')).toEqual({ status: 403, code: 'OUTSIDE_ROOTS' })
  })

  it('rejects other extensions, including none', () => {
    ;['qa-test-run/a.sqlite', 'qa-test-run/a.html', 'qa-test-run/a.svg', 'qa-test-run/a.jsonl', 'qa-test-run/a.js',
      'qa-test-run/a', 'qa-test-run/a.md.html', 'qa-test-run/a.png.exe', 'qa-test-run/a.yaml', 'qa-test-run/a.txt']
      .forEach((p) => expect(rejected(p)).toEqual({ status: 403, code: 'EXTENSION_NOT_ALLOWED' }))
  })
})

describe('readEvidenceFile (real temp output folder)', () => {
  let tmp, outputDir, outside
  beforeAll(() => {
    tmp = mkdtempSync(join(tmpdir(), 'hs-evidence-'))
    outputDir = join(tmp, 'output')
    outside = join(tmp, 'outside')
    mkdirSync(join(outputDir, 'qa-test-run', 'BCIN-1', 'audit', 'cases'), { recursive: true })
    mkdirSync(join(outputDir, 'qa-test-plan', 'BCIN-1'), { recursive: true })
    mkdirSync(join(outputDir, 'harness-scorecard'), { recursive: true })
    mkdirSync(outside, { recursive: true })
    writeFileSync(join(outputDir, 'qa-test-run', 'BCIN-1', 'audit', 'I-01.md'), '# Issue <script>alert(1)</script>\n')
    writeFileSync(join(outputDir, 'qa-test-run', 'BCIN-1', 'issues.json'), '{"a":1}')
    writeFileSync(join(outputDir, 'qa-test-run', 'BCIN-1', 'shot.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47]))
    writeFileSync(join(outputDir, 'qa-test-run', 'BCIN-1', 'shot.JPG'), Buffer.from([0xff, 0xd8]))
    writeFileSync(join(outputDir, 'qa-test-run', 'BCIN-1', 'shot.webp'), Buffer.from('RIFF'))
    writeFileSync(join(outputDir, 'qa-test-plan', 'BCIN-1', 'draft.yaml'), 'cases: []\n')
    writeFileSync(join(outputDir, 'qa-test-plan', 'BCIN-1', 'notes.md'), 'plan notes')
    writeFileSync(join(outputDir, 'qa-test-plan', 'BCIN-1', 'draft.frozen.json'), '{"source":"test-plan.md"}')
    mkdirSync(join(outputDir, 'qa-test-run', 'BCIN-1', 'runs', 'r1', 'receipts'), { recursive: true })
    mkdirSync(join(outputDir, 'qa-test-run', 'BCIN-1', 'runs', 'r1', 'evidence', 'TC-15'), { recursive: true })
    writeFileSync(join(outputDir, 'qa-test-run', 'BCIN-1', 'runs', 'r1', 'receipts', 'session-claude-a.json'), '{"sessionId":"a"}')
    writeFileSync(join(outputDir, 'qa-test-run', 'BCIN-1', 'runs', 'r1', 'evidence', 'TC-15', 'step01.json'), '{"authToken":"secret"}')
    mkdirSync(join(outputDir, 'qa-test-run-old'), { recursive: true })
    writeFileSync(join(outputDir, 'qa-test-run-old', 'secret.md'), 'old run secret')
    writeFileSync(join(outputDir, 'harness-scorecard', 'ledger.md'), 'ledger')
    writeFileSync(join(outputDir, 'secret.md'), 'secret')
    writeFileSync(join(outside, 'secret.md'), 'outside secret')
    writeFileSync(join(outputDir, 'qa-test-run', 'BCIN-1', 'big.md'), Buffer.alloc(2 * 1024 * 1024 + 1, 0x61))
    writeFileSync(join(outputDir, 'qa-test-run', 'BCIN-1', 'okbig.png'), Buffer.alloc(2 * 1024 * 1024 + 1, 0x61))
    writeFileSync(join(outputDir, 'qa-test-run', 'BCIN-1', 'huge.png'), Buffer.alloc(10 * 1024 * 1024 + 1, 0x61))
    symlinkSync(join(outside, 'secret.md'), join(outputDir, 'qa-test-run', 'BCIN-1', 'link-out.md'))
    symlinkSync(join(outputDir, 'secret.md'), join(outputDir, 'qa-test-run', 'BCIN-1', 'link-root.md'))
    symlinkSync(join(outputDir, 'qa-test-plan', 'BCIN-1', 'notes.md'), join(outputDir, 'qa-test-run', 'BCIN-1', 'link-plan.md'))
    symlinkSync(join(outputDir, 'qa-test-run-old', 'secret.md'), join(outputDir, 'qa-test-run', 'BCIN-1', 'link-sibling.md'))
    symlinkSync(join(outputDir, 'qa-test-run-old'), join(outputDir, 'qa-test-run', 'dir-sibling'))
    symlinkSync(join(outputDir, 'qa-test-run', 'BCIN-1', 'audit', 'I-01.md'), join(outputDir, 'qa-test-run', 'BCIN-1', 'link-in.md'))
    symlinkSync(outside, join(outputDir, 'qa-test-run', 'dir-out'))
    symlinkSync(join(outputDir, 'harness-scorecard'), join(outputDir, 'qa-test-plan', 'dir-hs'))
    mkdirSync(join(outputDir, 'qa-test-run', 'folder.md'))
    writeFileSync(join(outputDir, 'qa-test-run', 'BCIN-1', 'runs', 'r1', 'task.json'), '{"token":"SECRET-X"}')
    symlinkSync(join(outputDir, 'qa-test-run', 'BCIN-1', 'runs', 'r1', 'task.json'), join(outputDir, 'qa-test-run', 'BCIN-1', 'link-json.md'))
    mkdirSync(join(outputDir, 'qa-wdio-author', 'BCIN-9', 'runs', 'r1'), { recursive: true })
    symlinkSync(join(outputDir, 'qa-test-run', 'BCIN-1', 'audit', 'I-01.md'), join(outputDir, 'qa-wdio-author', 'BCIN-9', 'runs', 'r1', 'HANDOFF.md'))
  })

  it('a qa-wdio-author HANDOFF.md that links into another root is 403', async () => {
    expect(await read('qa-wdio-author/BCIN-9/runs/r1/HANDOFF.md')).toEqual({ status: 403, code: 'OUTSIDE_ROOTS' })
  })

  // Security review 2026-11-18: the rules apply to the file a link resolves to, not only its name.
  it('a .md symlink to a file the rules refuse (a run JSON) is 403; a .md link to a .md stays served', async () => {
    expect(await read('qa-test-run/BCIN-1/link-json.md')).toEqual({ status: 403, code: 'LINK_TARGET_NOT_ALLOWED' })
    expect(await read('qa-test-run/BCIN-1/link-in.md')).toMatchObject({ status: 200 })
  })
  afterAll(() => rmSync(tmp, { recursive: true, force: true }))

  const read = (relPath) => readEvidenceFile({ outputDir, relPath })

  it('serves markdown, session receipts and the plan frozen draft as text/plain', async () => {
    const md = await read('qa-test-run/BCIN-1/audit/I-01.md')
    expect(md).toMatchObject({ status: 200, contentType: 'text/plain; charset=utf-8' })
    expect(md.body.toString('utf8')).toBe('# Issue <script>alert(1)</script>\n')
    for (const p of ['qa-test-run/BCIN-1/runs/r1/receipts/session-claude-a.json', 'qa-test-plan/BCIN-1/draft.frozen.json', 'qa-test-plan/BCIN-1/notes.md']) {
      expect(await read(p)).toMatchObject({ status: 200, contentType: 'text/plain; charset=utf-8' })
    }
  })

  it('refuses other run artifacts that exist on disk (a step JSON under evidence/, issues.json, YAML)', async () => {
    expect(await read('qa-test-run/BCIN-1/runs/r1/evidence/TC-15/step01.json')).toEqual({ status: 403, code: 'FILE_NOT_ALLOWED' })
    expect(await read('qa-test-run/BCIN-1/issues.json')).toEqual({ status: 403, code: 'FILE_NOT_ALLOWED' })
    expect(await read('qa-test-plan/BCIN-1/draft.yaml')).toEqual({ status: 403, code: 'EXTENSION_NOT_ALLOWED' })
  })

  // rootReal + sep, not rootReal alone: output/qa-test-run-old/ shares the root's name as a prefix.
  it('a symlink into a sibling folder whose name starts with the root (qa-test-run-old/) is 403', async () => {
    expect(await read('qa-test-run/BCIN-1/link-sibling.md')).toEqual({ status: 403, code: 'OUTSIDE_ROOTS' })
    expect(await read('qa-test-run/dir-sibling/secret.md')).toEqual({ status: 403, code: 'OUTSIDE_ROOTS' })
  })

  it('serves images with their image content type', async () => {
    expect(await read('qa-test-run/BCIN-1/shot.png')).toMatchObject({ status: 200, contentType: 'image/png' })
    expect(await read('qa-test-run/BCIN-1/shot.JPG')).toMatchObject({ status: 200, contentType: 'image/jpeg' })
    expect(await read('qa-test-run/BCIN-1/shot.webp')).toMatchObject({ status: 200, contentType: 'image/webp' })
  })

  it('passes path-check failures through unchanged', async () => {
    expect(await read('qa-test-run/../secret.md')).toEqual({ status: 403, code: 'TRAVERSAL' })
    expect(await read('secret.md')).toEqual({ status: 403, code: 'OUTSIDE_ROOTS' })
    expect(await read('harness-scorecard/ledger.md')).toEqual({ status: 403, code: 'OUTSIDE_ROOTS' })
  })

  it('returns 404 for a missing file or a missing root', async () => {
    expect(await read('qa-test-run/BCIN-1/nope.md')).toEqual({ status: 404, code: 'NOT_FOUND' })
    expect(await read('qa-test-run/BCIN-1/audit/I-01.md/x.md')).toEqual({ status: 404, code: 'NOT_FOUND' })
    expect(await readEvidenceFile({ outputDir: join(tmp, 'no-output'), relPath: 'qa-test-run/a.md' })).toEqual({ status: 404, code: 'NOT_FOUND' })
  })

  it('refuses a file symlink that points outside the roots', async () => {
    expect(await read('qa-test-run/BCIN-1/link-out.md')).toEqual({ status: 403, code: 'OUTSIDE_ROOTS' })
    expect(await read('qa-test-run/BCIN-1/link-root.md')).toEqual({ status: 403, code: 'OUTSIDE_ROOTS' })
  })

  it('refuses a symlink that crosses from one root into the other', async () => {
    expect(await read('qa-test-run/BCIN-1/link-plan.md')).toEqual({ status: 403, code: 'OUTSIDE_ROOTS' })
  })

  it('allows a symlink that stays inside the same root', async () => {
    expect(await read('qa-test-run/BCIN-1/link-in.md')).toMatchObject({ status: 200 })
  })

  it('refuses a symlinked directory that points outside the roots', async () => {
    expect(await read('qa-test-run/dir-out/secret.md')).toEqual({ status: 403, code: 'OUTSIDE_ROOTS' })
    expect(await read('qa-test-plan/dir-hs/ledger.md')).toEqual({ status: 403, code: 'OUTSIDE_ROOTS' })
  })

  it('refuses something that is not a regular file', async () => {
    expect(await read('qa-test-run/folder.md')).toEqual({ status: 403, code: 'NOT_A_FILE' })
  })

  it('caps text at 2 MB and images at 10 MB with 413', async () => {
    expect(await read('qa-test-run/BCIN-1/big.md')).toEqual({ status: 413, code: 'TOO_LARGE' })
    expect(await read('qa-test-run/BCIN-1/okbig.png')).toMatchObject({ status: 200, contentType: 'image/png' })
    expect(await read('qa-test-run/BCIN-1/huge.png')).toEqual({ status: 413, code: 'TOO_LARGE' })
  })
})

// Decision (2026-11-18 review): the root folder itself may be a symlink out of output/ (a relocated
// output folder). Containment is checked against the root's real path, so the relocated root is
// served, and a symlink inside it still cannot leave it.
describe('readEvidenceFile with output/qa-test-run itself a symlink out of output/', () => {
  let tmp, outputDir
  beforeAll(() => {
    tmp = mkdtempSync(join(tmpdir(), 'hs-evidence-reloc-'))
    outputDir = join(tmp, 'output')
    const relocated = join(tmp, 'elsewhere', 'qa-test-run')
    mkdirSync(join(relocated, 'BCIN-1'), { recursive: true })
    mkdirSync(outputDir, { recursive: true })
    writeFileSync(join(relocated, 'BCIN-1', 'test-results.md'), '# relocated results')
    writeFileSync(join(tmp, 'elsewhere', 'secret.md'), 'beside the relocated root')
    symlinkSync(join(tmp, 'elsewhere', 'secret.md'), join(relocated, 'BCIN-1', 'link-up.md'))
    symlinkSync(relocated, join(outputDir, 'qa-test-run'))
  })
  afterAll(() => rmSync(tmp, { recursive: true, force: true }))

  it('keeps serving files under the relocated root', async () => {
    const res = await readEvidenceFile({ outputDir, relPath: 'qa-test-run/BCIN-1/test-results.md' })
    expect(res).toMatchObject({ status: 200 })
    expect(res.body.toString('utf8')).toBe('# relocated results')
  })

  it('still refuses a symlink that leaves the relocated root', async () => {
    expect(await readEvidenceFile({ outputDir, relPath: 'qa-test-run/BCIN-1/link-up.md' })).toEqual({ status: 403, code: 'OUTSIDE_ROOTS' })
  })
})
