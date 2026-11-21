// F1i: Spectre keeps only the newest runs of a suite, so a later run can find a run page gone.
// The images an earlier run of this profile saved for the same shot (named with their sha256 in that
// run's gathered.json raws[].spectre) are copied into this run instead, only while they still match.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { slug } from '../../../../../lib/qa-review/index.mjs'
import { loadShotRecovery, spectreIndex } from '../../lib/runstate/savedSpectre.mjs'

const sha = (b) => createHash('sha256').update(b).digest('hex')
const PNG = (n) => Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from(`image-${n}`)])
const PAGE = '<html>run 4975</html>'
const S = 'http://10.23.33.4:3000/projects/wdio_ci/suites/reset/runs/4975'
const URL_A = `${S}#test_11`
const ROLES = ['baseline', 'test', 'diff']

const earlierShot = (runId, url = URL_A, over = {}) => {
  const dir = `evidence/${slug(`${runId}:wdio-jenkins:Reset_WDIO:TC1`)}/spectre`
  return {
    tcId: 'TC1', caseId: `${runId}:wdio-jenkins:Reset_WDIO:TC1`, name: 'TC1 - a', url, runUrl: S, runId: 4975, testId: 11, line: 3,
    page: { path: 'evidence/_spectre/run-4975.html', sha256: sha(PAGE) },
    images: ROLES.map((role, i) => ({ role, path: `${dir}/${role}.png`, url: `http://10.23.33.4:3000/media/${role}`, sha256: sha(PNG(i)) })),
    reason: null, unconverted: [], ...over,
  }
}
const stored = (shots) => ({ kind: 'GatherResult', raws: [{ job: 'Reset_WDIO', build: { number: 75 }, spectre: shots }] })

describe('spectreIndex (pure)', () => {
  it('Spectre shot url → the newest run that saved its page and all three images', () => {
    const index = spectreIndex([
      { runId: 'p:2026-11-20-2', dir: '/d/2', stored: stored([earlierShot('p:2026-11-20-2', URL_A, { images: [], reason: 'gone', page: null })]) },
      { runId: 'p:2026-11-20', dir: '/d/1', stored: stored([earlierShot('p:2026-11-20')]) },
      { runId: 'p:2026-11-19', dir: '/d/0', stored: stored([earlierShot('p:2026-11-19')]) },
    ])
    expect([...index.keys()]).toEqual([URL_A])
    expect(index.get(URL_A)).toMatchObject({ runId: 'p:2026-11-20', dir: '/d/1', page: { path: 'evidence/_spectre/run-4975.html' } })
    expect(index.get(URL_A).images.map((i) => i.role)).toEqual(ROLES)
  })

  it('skips shots without a page, without three images, with a path outside the run folder or no sha256; a missing gathered.json adds nothing', () => {
    const bad = (over) => earlierShot('p:2026-11-20', `${S}#test_${Math.random()}`, over)
    const index = spectreIndex([
      { runId: 'p:2026-11-20', dir: '/d/1', stored: stored([
        bad({ page: null }), bad({ images: earlierShot('x').images.slice(0, 2) }),
        bad({ page: { path: '../x.html', sha256: 'a' } }), bad({ images: earlierShot('x').images.map((i) => ({ ...i, sha256: null })) }),
      ]) },
      { runId: 'p:2026-11-19', dir: '/d/0', stored: null },
    ])
    expect(index.size).toBe(0)
  })
})

let root
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'ar-saved-spectre-')) })
afterEach(() => rmSync(root, { recursive: true, force: true }))

const profileDir = () => join(root, 'output', 'automation-review', 'afternoon')
const put = (path, body) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, body) }
const saveEarlierRun = (folder, { shot = earlierShot(`afternoon:${folder}`), images = ROLES.map((_, i) => PNG(i)) } = {}) => {
  const dir = join(profileDir(), folder)
  put(join(dir, shot.page.path), PAGE)
  shot.images.forEach((img, i) => put(join(dir, img.path), images[i]))
  put(join(dir, 'gathered.json'), JSON.stringify(stored([shot])))
}
const RUN_ID = 'afternoon:2026-11-20-2'
const runDir = () => join(profileDir(), '2026-11-20-2')
const shot = (k = 0) => ({ tcId: 'TC1', caseId: `${RUN_ID}:wdio-jenkins:Reset_WDIO:TC1`, url: URL_A, runId: 4975, k })
const recovery = (runId = RUN_ID) => loadShotRecovery({ dataRoot: root, profile: { id: 'afternoon' }, runId, runDir: runDir() })

describe('loadShotRecovery', () => {
  it('copies the earlier run\'s page and images (sha256 checked) to this run\'s own paths and names the run', async () => {
    saveEarlierRun('2026-11-20')
    const out = await recovery()(shot())
    const mine = `evidence/${slug(shot().caseId)}/spectre`
    expect(out.savedFrom).toBe('afternoon:2026-11-20')
    expect(out.page).toEqual({ path: 'evidence/_spectre/run-4975.html', sha256: sha(PAGE) })
    expect(out.images).toEqual(ROLES.map((role, i) => ({ role, path: `${mine}/${role}.png`, url: `http://10.23.33.4:3000/media/${role}`, sha256: sha(PNG(i)) })))
    expect(out.files).toEqual(ROLES.map((role) => join(runDir(), `${mine}/${role}.png`)))
    expect(readFileSync(join(runDir(), 'evidence/_spectre/run-4975.html'), 'utf8')).toBe(PAGE)
    ROLES.forEach((role, i) => expect(readFileSync(join(runDir(), `${mine}/${role}.png`))).toEqual(PNG(i)))
  })

  it('a later shot of the case goes to shot-<k+1>/', async () => {
    saveEarlierRun('2026-11-20')
    const out = await recovery()(shot(1))
    expect(out.images[0].path).toBe(`evidence/${slug(shot().caseId)}/spectre/shot-2/baseline.png`)
  })

  it('a file that no longer matches its sha256, or is gone, is not used and nothing is written', async () => {
    saveEarlierRun('2026-11-20', { images: [PNG(0), PNG(9), PNG(2)] })
    expect(await recovery()(shot())).toBeNull()
    expect(existsSync(join(runDir(), 'evidence'))).toBe(false)
    rmSync(join(profileDir(), '2026-11-20', 'evidence'), { recursive: true })
    expect(await recovery()(shot())).toBeNull()
  })

  it('only earlier runs within 30 days count; this run and later runs never', async () => {
    saveEarlierRun('2026-10-20')
    expect(await recovery()(shot())).toBeNull()
    saveEarlierRun('2026-10-21')
    expect((await recovery()(shot())).savedFrom).toBe('afternoon:2026-10-21')
    expect(await recovery('afternoon:2026-10-20')(shot())).toBeNull()
  })

  it('an unknown shot, unlistable run folders or an unreadable gathered.json → null, never a failure', async () => {
    saveEarlierRun('2026-11-20')
    expect(await recovery()({ ...shot(), url: `${S}#test_99` })).toBeNull()
    put(join(profileDir(), '2026-11-19', 'gathered.json'), '{ not json')
    expect((await recovery()(shot())).savedFrom).toBe('afternoon:2026-11-20')
    rmSync(profileDir(), { recursive: true })
    put(profileDir(), 'not a folder')
    expect(await recovery()(shot())).toBeNull()
  })
})
