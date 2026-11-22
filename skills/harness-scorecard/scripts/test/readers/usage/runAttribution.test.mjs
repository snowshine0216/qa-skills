import { describe, expect, it } from 'vitest'
import { tagUsage } from '../../../lib/readers/usage/runAttribution.mjs'
import { runWindows } from '../../../lib/readers/usage/runWindows.mjs'
import { entry, t } from './runCostFixtures.mjs'

const RUN = 'automation-review/afternoon/2026-11-20'
const FIX = `${RUN}/handoff/fix/tc-1`
const NOW = Date.parse(t(1000))

// Review (0–100) and hand (100–200) of one folder in one session, and a fix (200–300) inside it.
const windows = runWindows([
  { skill: 'automation-review', runDir: RUN, key: RUN, startedAt: t(0), endedAt: t(100) },
  { skill: 'automation-review-hand', runDir: RUN, key: `${RUN}#hand`, startedAt: t(101), endedAt: t(200) },
  { skill: 'automation-review-fix', runDir: FIX, key: FIX, startedAt: t(201), endedAt: t(300) },
], NOW).map((w) => ({ ...w, agentTypes: { [RUN]: ['automation-review-judge'], [`${RUN}#hand`]: ['automation-review-hand'], [FIX]: ['automation-review-fix'] }[w.key] }))

const ownerOf = (subagent) => tagUsage({ main: [], subagents: [{ usage: [entry(subagent.firstMin)], firstTs: t(subagent.firstMin), ...subagent }], windows })[0].owner

describe('tagUsage: runs that share a folder (SPEC-verify-areview-cost §4.8)', () => {
  it('a subagent naming the folder goes to the run whose config knows its agentType, wherever it starts', () => {
    expect(ownerOf({ id: 'h', agentType: 'automation-review-hand', namedRuns: [RUN], firstMin: 50 })).toEqual({ kind: 'run', key: `${RUN}#hand` })
    expect(ownerOf({ id: 'j', agentType: 'automation-review-judge', namedRuns: [RUN], firstMin: 150 })).toEqual({ kind: 'run', key: RUN })
  })

  it('an untyped subagent naming the folder goes to the run of that folder whose window holds its first line', () => {
    expect(ownerOf({ id: 'g', agentType: 'general-purpose', namedRuns: [RUN], firstMin: 150 })).toEqual({ kind: 'run', key: `${RUN}#hand` })
  })

  it('an untyped subagent naming the folder outside both windows is shared by its runs', () => {
    expect(ownerOf({ id: 'g', agentType: 'general-purpose', namedRuns: [RUN], firstMin: 250 })).toEqual({ kind: 'shared', runs: [RUN, `${RUN}#hand`] })
  })

  it('a subagent naming a fix folder (whose path holds its run folder too) goes to the fix', () => {
    expect(ownerOf({ id: 'f', agentType: 'implementer', namedRuns: [RUN, FIX], firstMin: 150 })).toEqual({ kind: 'run', key: FIX })
  })

  it('main-thread usage goes to the run whose window holds it', () => {
    const items = tagUsage({ main: [entry(50), entry(150), entry(250), entry(400)], subagents: [], windows })
    expect(items.map((i) => i.owner)).toEqual([{ kind: 'run', key: RUN }, { kind: 'run', key: `${RUN}#hand` }, { kind: 'run', key: FIX }, { kind: 'rest' }])
  })
})
