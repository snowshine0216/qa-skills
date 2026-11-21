// F1i end to end: Spectre answers 404 for the run pages (purged), an earlier run of the profile saved
// the shots' images; `run` copies them in (savedFrom in run.json), the cases and judge inputs use them,
// and a shot nobody saved is still missing (run warning, judge input imagesMissing).
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { slug } from '../../../../../lib/qa-review/index.mjs'
import { runCommand } from '../../lib/cli/runCommand.mjs'
import { fakeJenkins, pipelineDeps, runDirOf } from './pipelineFixture.mjs'

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), '../adapters/wdio-jenkins/parse/fixtures')
const S = 'http://10.23.33.4:3000/projects/wdio_ci/suites/reset-reset-from-info-window/runs/4975'
const EARLIER = 'reporteditor:2026-11-17'
const CASE = 'reporteditor:2026-11-18:wdio-jenkins:Unreadable:TC56748'
const ROLES = ['baseline', 'test', 'diff']
const PAGE = '<html>run 4975</html>'
const sha = (b) => createHash('sha256').update(b).digest('hex')
const png = (n) => Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from(`saved-${n}`)])

let root
beforeEach(() => { root = realpathSync(mkdtempSync(join(tmpdir(), 'ar-spectre-reuse-'))) })
afterEach(() => rmSync(root, { recursive: true, force: true }))

const put = (path, body) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, body) }
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))

// The earlier run saved the first shot (test_8112343) only.
const saveEarlierRun = () => {
  const dir = join(root, 'output/automation-review/reporteditor/2026-11-17')
  const shotDir = `evidence/${slug(`${EARLIER}:wdio-jenkins:Unreadable:TC56748`)}/spectre`
  const images = ROLES.map((role, i) => ({ role, path: `${shotDir}/${role}.png`, url: `http://10.23.33.4:3000/media/${role}`, sha256: sha(png(i)) }))
  put(join(dir, 'evidence/_spectre/run-4975.html'), PAGE)
  images.forEach((img, i) => put(join(dir, img.path), png(i)))
  const shot = { tcId: 'TC56748', caseId: `${EARLIER}:wdio-jenkins:Unreadable:TC56748`, name: 'TC56748 - 600_CancelReset', url: `${S}#test_8112343`, runUrl: S,
    runId: 4975, testId: 8112343, line: 1, page: { path: 'evidence/_spectre/run-4975.html', sha256: sha(PAGE) }, images, reason: null, unconverted: [] }
  put(join(dir, 'gathered.json'), JSON.stringify({ kind: 'GatherResult', raws: [{ job: 'Unreadable', build: { number: 5 }, spectre: [shot] }] }))
}

const deps = () => ({
  ...pipelineDeps(root),
  makeJenkinsIo: () => {
    const real = fakeJenkins()
    return { ...real, console: async (name, n) => (name === 'Unreadable' ? readFileSync(join(FIXTURES, 'reset-72.console.txt'), 'utf8') : real.console(name, n)) }
  },
  makeSpectreIo: () => ({
    fetchPage: async () => { throw Object.assign(new Error('spectre fetch failed (exit 22): curl: (22) The requested URL returned error: 404'), { status: 404 }) },
    download: async () => { throw new Error('not expected') },
  }),
})

describe('run: Spectre run pages gone, an earlier run saved the images (F1i)', () => {
  it('copies the saved shot in (savedFrom), the case and its judge input use it; the unsaved shot stays missing and says why', async () => {
    saveEarlierRun()
    const out = await runCommand(['--profile', 'reporteditor'], deps())
    expect(out.exitCode).toBe(0)
    const dir = runDirOf(root)
    const run = readJson(join(dir, 'run.json'))
    const shots = run.gather.spectre.filter((s) => s.caseId === CASE)
    expect(shots.map((s) => [s.url, s.images, s.savedFrom ?? null, s.reason?.slice(0, 26) ?? null])).toEqual([
      [`${S}#test_8112343`, 3, EARLIER, null],
      [`${S}#test_8112348`, 0, null, 'Spectre run 4975 is gone ('],
    ])
    const kase = readJson(join(dir, 'cases', `${slug(CASE)}.json`))
    const images = kase.evidence.filter((e) => /^spectre-(baseline|test|diff)$/.test(e.kind))
    expect(images.map((e) => e.path)).toEqual(ROLES.map((role) => `evidence/${slug(CASE)}/spectre/${role}.png`))
    images.forEach((e, i) => expect(readFileSync(join(dir, e.path))).toEqual(png(i)))
    expect(existsSync(join(dir, 'evidence/_spectre/run-4975.html'))).toBe(true)
    const inputs = readdirSync(join(dir, 'judgment/in')).map((f) => readJson(join(dir, 'judgment/in', f)))
    const mine = inputs.find((i) => i.cases.some((c) => c.caseId === CASE))
    expect(mine.images.filter((i) => i.caseId === CASE).map((i) => i.role)).toEqual(ROLES)
    expect(mine.imagesMissing).toEqual([{ caseId: CASE, count: 1, reason: expect.stringMatching(/^Spectre run 4975 is gone \(HTTP 404\)/) }])
  })
})
