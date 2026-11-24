// The rows the real readers make from the frozen 2026-11-24 fixtures: Jira (fakeJira defectWorld) for
// features and defects, then GitHub (fakeGh golden hits) for the PRs of those defects. Test support.
import { createInvoker } from '../../../lib/readers/jira/client.mjs'
import { readReleaseWithPrs } from '../../../lib/readers/delivery/releaseRead.mjs'
import { createPacer } from '../../../lib/readers/delivery/pacer.mjs'
import { emptyCache } from '../../../lib/readers/delivery/prCache.mjs'
import { defectWorld, fakeRun } from '../../readers/delivery/fakeJira.mjs'
import { fakeClock, fakeGh, ghWorld, goldenHits } from '../../readers/delivery/fakeGh.mjs'

export const READ_AT = '2026-11-24T08:00:00.000Z'
export const CONFIG = Object.freeze({
  owners: ['5c6689ca27daf22edc5dc5be'], mossLogin: 'svs-moss_mstr', mossLabel: 'defect-fix-by-mstr-agent-coding', githubOwners: ['mstr-kiai', 'mstr-modules'],
})

export const readGolden = async ({ world = ghWorld() } = {}) => {
  const client = createInvoker({ scriptPath: 'unused', run: fakeRun(defectWorld()) })
  const clock = fakeClock()
  const out = await readReleaseWithPrs({
    invoke: client.invoke, gh: { run: fakeGh(world), pace: createPacer({ now: clock.now, sleep: clock.sleep }) },
    release: '26.12', config: CONFIG, readAt: READ_AT, tested: new Set(), cache: emptyCache(),
  })
  return { rows: out.rows, receipts: [out.receipt] }
}

// Variant: #944 without MOSS's later PR. The golden hits minus MOSS's merged productstrings#17589 for
// BCIN-10936, so the closed workstation-homescreen-admin#944 has no replacement under §5.2 rule 2 and
// stays asked: the one "Why was MOSS's PR closed?" card the answer-flow tests need. The frozen fixture
// files are unchanged.
const isMossLater944 = (h) => h.number === 17589 && h.repository?.nameWithOwner === 'mstr-kiai/productstrings'
export const asked944World = () => ghWorld({ hits: goldenHits().filter((h) => !isMossLater944(h)) })
export const readGoldenAsked944 = () => readGolden({ world: asked944World() })
