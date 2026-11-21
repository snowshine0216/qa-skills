// F1e (I/O edge): `hand` re-resolves a carried open call from its run's gathered.json and saved
// spec sources (evidence/_spec/<sha8>/); missing sources keep the old resolution with a warning.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { slug } from '../../../../../lib/qa-review/index.mjs'
import { handCommand } from '../../lib/cli/hand.mjs'
import { runCommand } from '../../lib/cli/runCommand.mjs'
import { pipelineDeps } from '../cli/pipelineFixture.mjs'
import { PROD, PROD_SLUG, createHandRun, readJson } from './handRun.mjs'

describe('hand: a carried open call is re-resolved from its run\'s saved sources (F1e)', () => {
  let t
  let later
  const STALE = { unresolved: 'need the URL shape of openReport (old resolver)' }
  const hand2 = () => handCommand(['--run', later], t.deps())
  const earlierRequest = () => readJson(join(later, 'hand', 'manifest.json')).requests.find((r) => r.caseId === PROD)

  beforeEach(async () => {
    t = await createHandRun()
    const out = await runCommand(['--profile', 'reporteditor', '--date', '2026-11-19'], { ...pipelineDeps(t.root, { TEST_SPAWN_OUTPUT_MODE: 'materialize' }), packPath: join(t.root, 'pack.json') })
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
})
