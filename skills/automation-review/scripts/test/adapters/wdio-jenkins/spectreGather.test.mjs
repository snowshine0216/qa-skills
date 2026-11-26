import { describe, it, expect } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { slug } from '../../../../../../lib/qa-review/index.mjs'
import { gatherSpectre, runPageFile, spectrePlan } from '../../../lib/adapters/wdio-jenkins/spectreGather.mjs'
import { gatherRun } from '../../../lib/adapters/wdio-jenkins/gather.mjs'
import { createFsIo } from '../../../lib/runstate/runFolder.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const fixture = (name) => readFileSync(join(HERE, 'parse', 'fixtures', name), 'utf8')
const RUN_ID = 'afternoon:2026-11-18'
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')
const sha = (b) => createHash('sha256').update(b).digest('hex')
const S = 'http://10.23.33.4:3000/projects/wdio_ci/suites/reset-reset-from-info-window/runs'

const raw = (consoleText, job = 'Reset_WDIO') => ({ job, source: 'LibraryHome', parent: null, build: { number: 72, url: 'http://j.test/job/Reset_WDIO/72/', timestamp: 1, result: 'FAILURE' }, consolePath: 'x', consoleText, consoleError: null })

// The Spectre boundary: canned pages; downloads write real PNG bytes inside the run dir.
const fakeSpectre = (pages, { failRole } = {}) => {
  const fetched = []
  return {
    fetched,
    fetchPage: async (url) => {
      fetched.push(url)
      if (!(url in pages)) throw new Error('spectre fetch failed (exit 22): 404')
      return pages[url]
    },
    download: async (url, dest) => {
      if (failRole && dest.endsWith(`/${failRole}`)) throw new Error('spectre download: not a PNG or JPEG')
      mkdirSync(dirname(dest), { recursive: true })
      writeFileSync(`${dest}.png`, PNG)
      return { path: `${dest}.png`, ext: 'png', bytes: PNG.length, sha256: sha(PNG) }
    },
  }
}

const runDir = () => mkdtempSync(join(tmpdir(), 'spectre-gather-'))

describe('spectrePlan', () => {
  it('Reset #72: one shot per screenshot name, the last attempt, with the case id', () => {
    const plan = spectrePlan(raw(fixture('reset-72.console.txt')), RUN_ID)
    expect(plan.map((s) => [s.tcId, s.k, s.runId, s.testId])).toEqual([['TC56748', 0, 4975, 8112343], ['TC56748', 1, 4975, 8112348]])
    expect(plan[0].caseId).toBe('afternoon:2026-11-18:wdio-jenkins:Reset_WDIO:TC56748')
  })

  it('an unreadable console plans nothing', () => {
    expect(spectrePlan({ ...raw(null), consoleError: 'x' }, RUN_ID)).toEqual([])
  })
})

describe('gatherSpectre', () => {
  it('fetches each run page once, downloads baseline/test/diff into evidence/<caseSlug>/spectre/', async () => {
    const dir = runDir()
    const spectre = fakeSpectre({ [`${S}/4975`]: fixture('spectre-run-4975.html') })
    const [out] = await gatherSpectre([raw(fixture('reset-72.console.txt'))], { spectre, fs: createFsIo() }, dir, RUN_ID)
    expect(spectre.fetched).toEqual([`${S}/4975`])
    const caseSlug = slug(`${RUN_ID}:wdio-jenkins:Reset_WDIO:TC56748`)
    const [first, second] = out.spectre
    expect(first).toMatchObject({ tcId: 'TC56748', name: 'TC56748 - 600_CancelReset', url: `${S}/4975#test_8112343`, reason: null })
    expect(first.page.path).toBe(runPageFile(4975))
    expect(first.page.sha256).toBe(sha(Buffer.from(fixture('spectre-run-4975.html'))))
    expect(readFileSync(join(dir, runPageFile(4975)), 'utf8')).toBe(fixture('spectre-run-4975.html'))
    expect(first.images).toEqual(['baseline', 'test', 'diff'].map((role, i) => ({
      role, path: `evidence/${caseSlug}/spectre/${role}.png`, sha256: sha(PNG),
      url: ['http://10.23.33.4:3000/media/AAAbaseline8112343?sha=b3a1d0483db65676', 'http://10.23.33.4:3000/media/BBBtest8112343?sha=90302204c1f20373&v=2', 'http://10.23.33.4:3000/media/CCCdiff8112343?sha=9852412eb217f4db'][i],
    })))
    expect(second.images[0].path).toBe(`evidence/${caseSlug}/spectre/shot-2/baseline.png`)
    expect(readFileSync(join(dir, first.images[2].path))).toEqual(PNG)
  })

  it('fewer than three images → the reason, no downloads', async () => {
    const page = '<tr id="test_8112343"><a href="/media/a"></a></tr>'
    const spectre = fakeSpectre({ [`${S}/4975`]: page })
    const [out] = await gatherSpectre([raw(fixture('reset-72.console.txt'))], { spectre, fs: createFsIo() }, runDir(), RUN_ID)
    expect(out.spectre[0]).toMatchObject({ images: [], reason: 'only 1 of 3 images on the Spectre run page' })
    expect(out.spectre[1]).toMatchObject({ images: [], reason: 'test_8112348 not on the Spectre run page' })
  })

  it('an unreadable run page → reason on every shot of that run, page null', async () => {
    const [out] = await gatherSpectre([raw(fixture('reset-72.console.txt'))], { spectre: fakeSpectre({}), fs: createFsIo() }, runDir(), RUN_ID)
    expect(out.spectre.map((s) => [s.page, s.reason])).toEqual([
      [null, 'Spectre run page not read (spectre fetch failed (exit 22): 404)'],
      [null, 'Spectre run page not read (spectre fetch failed (exit 22): 404)'],
    ])
  })

  it('a run page Spectre no longer keeps (HTTP 404) → the reason says the run is gone, not a raw curl error', async () => {
    const gone = Object.assign(new Error('spectre fetch failed (exit 22): curl: (22) The requested URL returned error: 404'), { status: 404 })
    const spectre = { ...fakeSpectre({}), fetchPage: async () => { throw gone } }
    const [out] = await gatherSpectre([raw(fixture('reset-72.console.txt'))], { spectre, fs: createFsIo() }, runDir(), RUN_ID)
    const reason = 'Spectre run 4975 is gone (HTTP 404): Spectre keeps only the newest runs of a suite, so its images can no longer be fetched'
    expect(out.spectre.map((s) => [s.page, s.images, s.reason])).toEqual([[null, [], reason], [null, [], reason]])
  })

  it('a rejected download keeps the other images and names the failed role', async () => {
    const spectre = fakeSpectre({ [`${S}/4975`]: fixture('spectre-run-4975.html') }, { failRole: 'diff' })
    const [out] = await gatherSpectre([raw(fixture('reset-72.console.txt'))], { spectre, fs: createFsIo() }, runDir(), RUN_ID)
    expect(out.spectre[0].images.map((i) => i.role)).toEqual(['baseline', 'test'])
    expect(out.spectre[0].reason).toBe('diff not downloaded (spectre download: not a PNG or JPEG)')
  })

  it('a console without Spectre sentences is returned unchanged', async () => {
    const r = raw(fixture('derivedElements-23.console.txt'))
    expect(await gatherSpectre([r], { spectre: fakeSpectre({}), fs: createFsIo() }, runDir(), RUN_ID)).toEqual([r])
  })
})

describe('gatherSpectre: JPEG copies for the page (io.spectre.derive)', () => {
  const JPEG = Buffer.from('ffd8ffe000104a464946', 'hex')
  // The converter boundary: writes <name>.thumb.jpg / .view.jpg, or fails for one role.
  const withDerive = (spectre, { failRole } = {}) => {
    const derived = []
    const derive = async (path) => {
      derived.push(path)
      if (failRole && path.endsWith(`/${failRole}.png`)) return { thumb: null, view: { path: path.replace(/\.png$/, '.view.jpg'), bytes: 1 } }
      const copies = ['thumb', 'view'].map((kind) => [kind, path.replace(/\.png$/, `.${kind}.jpg`)])
      copies.forEach(([, p]) => writeFileSync(p, JPEG))
      return Object.fromEntries(copies.map(([kind, p]) => [kind, { path: p, bytes: JPEG.length }]))
    }
    return { ...spectre, derive, derived }
  }

  it('makes both copies after each verified download; evidence entries stay the full-size PNG (path + sha256)', async () => {
    const dir = runDir()
    const spectre = withDerive(fakeSpectre({ [`${S}/4975`]: fixture('spectre-run-4975.html') }))
    const [out] = await gatherSpectre([raw(fixture('reset-72.console.txt'))], { spectre, fs: createFsIo() }, dir, RUN_ID)
    const caseSlug = slug(`${RUN_ID}:wdio-jenkins:Reset_WDIO:TC56748`)
    expect(spectre.derived.filter((p) => !p.includes('/shot-2/'))).toEqual(['baseline', 'test', 'diff'].map((r) => join(dir, `evidence/${caseSlug}/spectre/${r}.png`)))
    expect(spectre.derived).toHaveLength(6)
    expect(out.spectre[0].images.map((i) => Object.keys(i))).toEqual(Array(3).fill(['role', 'path', 'url', 'sha256']))
    expect(out.spectre[0].images[0]).toMatchObject({ path: `evidence/${caseSlug}/spectre/baseline.png`, sha256: sha(PNG) })
    expect(out.spectre[0].unconverted).toEqual([])
    expect(readFileSync(join(dir, `evidence/${caseSlug}/spectre/baseline.thumb.jpg`))).toEqual(JPEG)
  })

  it('a failed conversion names the role (run warning), keeps the image and no reason', async () => {
    const spectre = withDerive(fakeSpectre({ [`${S}/4975`]: fixture('spectre-run-4975.html') }), { failRole: 'diff' })
    const [out] = await gatherSpectre([raw(fixture('reset-72.console.txt'))], { spectre, fs: createFsIo() }, runDir(), RUN_ID)
    expect(out.spectre[0].images.map((i) => i.role)).toEqual(['baseline', 'test', 'diff'])
    expect(out.spectre[0]).toMatchObject({ unconverted: ['diff'], reason: null })
  })

  it('no converter on the io (non-macOS fake) → nothing converted, nothing flagged', async () => {
    const spectre = fakeSpectre({ [`${S}/4975`]: fixture('spectre-run-4975.html') })
    const [out] = await gatherSpectre([raw(fixture('reset-72.console.txt'))], { spectre, fs: createFsIo() }, runDir(), RUN_ID)
    expect(out.spectre[0].unconverted).toEqual([])
  })
})

describe('gatherSpectre: an earlier run\'s saved images when a Spectre GET fails (F1i)', () => {
  const gone = Object.assign(new Error('spectre fetch failed (exit 22): curl: (22) The requested URL returned error: 404'), { status: 404 })
  const saved = (shot) => ({
    savedFrom: 'afternoon:2026-11-20', page: { path: runPageFile(shot.runId), sha256: 'p' },
    images: ['baseline', 'test', 'diff'].map((role) => ({ role, path: `evidence/x/spectre/${role}.png`, url: `u/${role}`, sha256: role })),
    files: ['baseline', 'test', 'diff'].map((role) => `/run/evidence/x/spectre/${role}.png`),
  })

  it('a page that is gone → the saved images, savedFrom named, no reason; the page copies are made for each file', async () => {
    const asked = []
    const recover = async (shot) => { asked.push([shot.url, shot.k]); return saved(shot) }
    const derived = []
    const spectre = { ...fakeSpectre({}), fetchPage: async () => { throw gone }, derive: async (p) => { derived.push(p); return { thumb: {}, view: {} } } }
    const [out] = await gatherSpectre([raw(fixture('reset-72.console.txt'))], { spectre, fs: createFsIo() }, runDir(), RUN_ID, { recover })
    expect(asked).toEqual([[`${S}/4975#test_8112343`, 0], [`${S}/4975#test_8112348`, 1]])
    expect(out.spectre[0]).toMatchObject({ tcId: 'TC56748', url: `${S}/4975#test_8112343`, reason: null, savedFrom: 'afternoon:2026-11-20', unconverted: [], page: { path: runPageFile(4975), sha256: 'p' } })
    expect(out.spectre[0].images.map((i) => Object.keys(i))).toEqual(Array(3).fill(['role', 'path', 'url', 'sha256']))
    expect(derived).toHaveLength(6)
  })

  it('a failed image download also asks for the saved shot', async () => {
    const recover = async (shot) => saved(shot)
    const spectre = fakeSpectre({ [`${S}/4975`]: fixture('spectre-run-4975.html') }, { failRole: 'diff' })
    const [out] = await gatherSpectre([raw(fixture('reset-72.console.txt'))], { spectre, fs: createFsIo() }, runDir(), RUN_ID, { recover })
    expect(out.spectre[0]).toMatchObject({ reason: null, savedFrom: 'afternoon:2026-11-20' })
  })

  it('nothing saved (or the lookup throws) → the fresh reason stands; a complete fetch never asks', async () => {
    const asked = []
    const none = async (shot) => { asked.push(shot.k); return shot.k === 0 ? null : Promise.reject(new Error('disk')) }
    const spectre = { ...fakeSpectre({}), fetchPage: async () => { throw gone } }
    const [out] = await gatherSpectre([raw(fixture('reset-72.console.txt'))], { spectre, fs: createFsIo() }, runDir(), RUN_ID, { recover: none })
    expect(out.spectre.map((s) => [s.reason?.startsWith('Spectre run 4975 is gone'), s.savedFrom])).toEqual([[true, undefined], [true, undefined]])
    const ok = fakeSpectre({ [`${S}/4975`]: fixture('spectre-run-4975.html') })
    const never = async () => { throw new Error('not expected') }
    const [fresh] = await gatherSpectre([raw(fixture('reset-72.console.txt'))], { spectre: ok, fs: createFsIo() }, runDir(), RUN_ID, { recover: never })
    expect(fresh.spectre.every((s) => s.reason === null && s.savedFrom === undefined)).toBe(true)
  })
})

describe('gatherSpectre: bounded concurrency', () => {
  const JOBS = ['A_WDIO', 'B_WDIO', 'C_WDIO', 'D_WDIO', 'E_WDIO']
  const raws = () => JOBS.map((job) => raw(fixture('reset-72.console.txt'), job))
  // Downloads (and conversions) that take time, later jobs faster, counting how many run at once.
  const slowSpectre = () => {
    const base = fakeSpectre({ [`${S}/4975`]: fixture('spectre-run-4975.html') })
    const state = { inFlight: 0, max: 0 }
    const timed = (fn) => async (...args) => {
      state.inFlight += 1
      state.max = Math.max(state.max, state.inFlight)
      const job = JOBS.findIndex((j) => args.map(String).join(' ').includes(j))
      await new Promise((r) => setTimeout(r, 2 + 3 * (JOBS.length - Math.max(0, job))))
      state.inFlight -= 1
      return fn(...args)
    }
    return { spectre: { ...base, download: timed(base.download), derive: timed(async (path) => ({ thumb: { path }, view: { path } })) }, state }
  }

  it('runs up to 4 shots at once and keeps the output order and records of a one-at-a-time run', async () => {
    const serial = await gatherSpectre(raws(), { spectre: fakeSpectre({ [`${S}/4975`]: fixture('spectre-run-4975.html') }), fs: createFsIo() }, runDir(), RUN_ID)
    const { spectre, state } = slowSpectre()
    const parallel = await gatherSpectre(raws(), { spectre, fs: createFsIo() }, runDir(), RUN_ID)
    expect(parallel).toEqual(serial)
    expect(parallel.map((r) => r.job)).toEqual(JOBS)
    expect(state.max).toBeGreaterThan(1)
    expect(state.max).toBeLessThanOrEqual(4)
  })
})

const refsOf = (snaps) => snaps.map((s) => ({ job: s.job, source: s.source, parent: null, build: s.assessedBuild }))

describe('gatherRun wiring', () => {
  it('runs the Spectre step when io.spectre and a runId are given', async () => {
    const snapshots = [{ kind: 'JobSnapshot', source: 'LibraryHome', job: 'Reset_WDIO', url: 'http://j.test/job/Reset_WDIO/', state: 'failed',
      lastBuild: null, assessedBuild: { number: 72, url: 'http://j.test/job/Reset_WDIO/72/', timestamp: 1, result: 'FAILURE' }, olderCompleted: false, notAssessedReason: null }]
    const spectre = fakeSpectre({ [`${S}/4975`]: fixture('spectre-run-4975.html') })
    const io = { jenkins: { console: async () => fixture('reset-72.console.txt') }, fs: createFsIo(), spectre }
    const { raws } = await gatherRun(refsOf(snapshots), { sources: [] }, io, runDir(), { runId: RUN_ID })
    expect(raws[0].spectre).toHaveLength(2)
  })

  it('passes options.recoverShot to the Spectre step', async () => {
    const snapshots = [{ kind: 'JobSnapshot', source: 'LibraryHome', job: 'Reset_WDIO', url: 'http://j.test/job/Reset_WDIO/', state: 'failed',
      lastBuild: null, assessedBuild: { number: 72, url: 'http://j.test/job/Reset_WDIO/72/', timestamp: 1, result: 'FAILURE' }, olderCompleted: false, notAssessedReason: null }]
    const asked = []
    const io = { jenkins: { console: async () => fixture('reset-72.console.txt') }, fs: createFsIo(), spectre: fakeSpectre({}) }
    await gatherRun(refsOf(snapshots), { sources: [] }, io, runDir(), { runId: RUN_ID, recoverShot: async (shot) => { asked.push(shot.k); return null } })
    expect(asked).toEqual([0, 1])
  })
})
