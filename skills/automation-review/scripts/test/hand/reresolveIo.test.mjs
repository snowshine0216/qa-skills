// F1e (I/O edge): `hand` re-resolves a carried open call from its run's gathered.json and saved
// spec sources (evidence/_spec/<sha8>/); missing sources keep the old resolution with a warning.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { slug } from '../../../../../lib/qa-review/index.mjs'
import { handCommand } from '../../lib/cli/hand.mjs'
import { runCommand } from '../../lib/cli/runCommand.mjs'
import { fakeGit } from '../../lib/selftest/fixtureIo.mjs'
import { fakeJenkins, pipelineDeps } from '../cli/pipelineFixture.mjs'
import { PROD, PROD_SLUG, createHandRun, readJson } from './handRun.mjs'

describe('hand: a carried open call is re-resolved from its run\'s saved sources (F1e)', () => {
  let t
  let later
  const STALE = { unresolved: 'need the URL shape of openReport (old resolver)' }
  const hand2 = () => handCommand(['--run', later], t.deps())
  const earlierRequest = () => readJson(join(later, 'hand', 'manifest.json')).requests.find((r) => r.caseId === PROD)

  beforeEach(async () => {
    t = await createHandRun()
    const out = await runCommand(['--profile', 'reporteditor', '--date', '2026-11-19'], { ...pipelineDeps(t.root, { TEST_SPAWN_OUTPUT_MODE: 'materialize' }), makeJenkinsIo: () => fakeJenkins({ round: 2 }), packPath: join(t.root, 'pack.json') })
    later = out.runDir
    // This run has no qa-test packet for TC85654, so the earlier run's open call is checked itself.
    rmSync(join(later, 'handoff', 'qa-test', `${slug(PROD.replace('2026-11-18', '2026-11-19'))}.json`))
  })
  afterEach(() => t.cleanup())

  it('opens the URL the current resolver gives, not the stale one stored in the earlier case', async () => {
    const url = readJson(t.caseFile(PROD)).openUrl.value
    expect(url).toMatch(/^https?:\/\//)
    t.editCase(PROD, (k) => ({ ...k, openUrl: STALE }))
    rmSync(join(t.dir, 'handoff', 'qa-test', `${PROD_SLUG}.json`))
    const body = await hand2()
    expect(body).toMatchObject({ exitCode: 0, state: 'awaiting-hand' })
    const request = earlierRequest()
    expect(request.origin).toBe('earlier')
    expect(request.dispatch.args.task).toContain(`Open: ${url}`)
    expect(request.dispatch.args.task).not.toContain('old resolver')
    expect(readJson(t.caseFile(PROD)).openUrl).toEqual(STALE)
  })

  it('missing saved sources keep the stored resolution with a warning (the run goes on)', async () => {
    t.editCase(PROD, (k) => ({ ...k, openUrl: STALE }))
    rmSync(join(t.dir, 'handoff', 'qa-test', `${PROD_SLUG}.json`))
    for (const name of readdirSync(join(t.dir, 'evidence', '_spec'))) rmSync(join(t.dir, 'evidence', '_spec', name), { recursive: true })
    const body = await hand2()
    expect(body).toMatchObject({ exitCode: 0, state: 'awaiting-hand' })
    expect(body.warnings.some((w) => w.startsWith(`hand: open call ${PROD} keeps the resolution of reporteditor:2026-11-18`))).toBe(true)
    expect(earlierRequest().dispatch.args.task).toContain('old resolver')
  })

  // Coordinator decision 1 (2026-11-21): a URL-helper page object the earlier run did not save is read
  // from the test repo at the case's commit (read-only `show`) and saved into THIS run with its sha256.
  describe('a URL helper the earlier run did not save', () => {
    const HELPER = 'tests/wdio/pageObjects/library/LibraryPage.js'
    let sha8
    let helperFile
    const sha256 = (path) => createHash('sha256').update(readFileSync(path)).digest('hex')

    // The earlier run as if gathered before LibraryPage.js was read: no file, no gathered.json entry.
    const unsaveHelper = () => {
      rmSync(join(t.dir, helperFile))
      const gathered = readJson(join(t.dir, 'gathered.json'))
      const raws = gathered.raws.map((r) => (r.specSources?.files?.[HELPER] ? { ...r, specSources: { ...r.specSources, files: Object.fromEntries(Object.entries(r.specSources.files).filter(([p]) => p !== HELPER)) } } : r))
      writeFileSync(join(t.dir, 'gathered.json'), JSON.stringify({ ...gathered, raws }))
    }

    beforeEach(() => {
      sha8 = readJson(t.caseFile(PROD)).testRepo.commit.value.slice(0, 8)
      helperFile = `evidence/_spec/${sha8}/${HELPER}`
      t.editCase(PROD, (k) => ({ ...k, openUrl: STALE }))
      rmSync(join(t.dir, 'handoff', 'qa-test', `${PROD_SLUG}.json`))
      unsaveHelper()
      rmSync(join(later, 'evidence', '_spec'), { recursive: true })
    })

    it('is read from the test repo at the commit, saved into this run with its sha256, and resolves the open URL', async () => {
      const shows = []
      const git = { hasCommit: async () => true, show: async (sha, path) => { shows.push([sha.slice(0, 8), path]); return fakeGit().show(sha, path) } }
      const body = await handCommand(['--run', later], t.deps({ makeGitIo: () => git }))
      expect(body).toMatchObject({ exitCode: 0, state: 'awaiting-hand' })
      // The fixture repo has no BasePage.js, so that one is asked for too and stays unsaved.
      expect(shows).toContainEqual([sha8, HELPER])
      expect(existsSync(join(t.dir, helperFile))).toBe(false)
      const saved = join(later, helperFile)
      expect(existsSync(saved)).toBe(true)
      expect(readJson(join(later, 'run.json')).hand.sources).toContainEqual({ file: helperFile, sha256: sha256(saved), from: 'test-repo' })
      expect(earlierRequest().dispatch.args.task).toMatch(/\nOpen: https?:\/\//)
      expect((body.warnings ?? []).some((w) => w.includes('saved no'))).toBe(false)
    })

    it('copies the earlier run\'s saved spec files of the case into this run too (hand-setup reads this run\'s evidence)', async () => {
      await handCommand(['--run', later], t.deps())
      const spec = readJson(t.caseFile(PROD)).spec.value
      const file = `evidence/_spec/${sha8}/${spec}`
      expect(readFileSync(join(later, file), 'utf8')).toBe(readFileSync(join(t.dir, file), 'utf8'))
      expect(readJson(join(later, 'run.json')).hand.sources).toContainEqual({ file, sha256: sha256(join(t.dir, file)), from: 'reporteditor:2026-11-18' })
    })

    it('a commit the test repo clone does not have keeps the warning; nothing is read or fetched', async () => {
      const calls = []
      const git = { hasCommit: async () => false, show: async () => { calls.push('show'); return null }, fetchBranch: async () => { calls.push('fetch'); return { ok: true } } }
      const body = await handCommand(['--run', later], t.deps({ makeGitIo: () => git }))
      expect(calls).toEqual([])
      expect(body.warnings.some((w) => w.startsWith(`hand: open call ${PROD} re-resolved, open URL still unresolved: reporteditor:2026-11-18 saved no ${HELPER}`))).toBe(true)
      expect(existsSync(join(later, helperFile))).toBe(false)
    })
  })
})
