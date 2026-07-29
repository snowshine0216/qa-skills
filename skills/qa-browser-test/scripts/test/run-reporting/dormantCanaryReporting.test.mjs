// #470 — a dormant conditional canary is not a crash.
//
// BCIN-8194's final_report.md said "Blocked: 14" and filed
// campaign_74b986fd:canary:mandatory:Library-Subscription:consumption (CMP-8:canary-1) under
// "OTHER — executor crash (no result.json)", speculating "executor crash, retry-cap
// exhausted, or a stranded dependency". None of that happened. The unit correctly never
// activated: its master (the mis-routed Android unit) never reached master_pass, so
// activationEventsAfterMasterPass never unlocked it. The run's real split is 9 pass /
// 13 blocked / 1 CONDITIONAL.
//
// Zero journal events is the tell. A real crash leaves a scenario_start with no matching
// scenario_end; this unit had no events at all, across all 452 in the journal.
import { describe, it, expect } from 'vitest'
import {
  dormantConditionalCanaries,
  synthesizeMissingResults,
  countScenarioStatuses,
} from '../../lib/run-reporting/finalReportScenarios.mjs'

const CANARY = 'campaign_74b986fd:canary:mandatory:Library-Subscription:consumption'
const MASTER = 'campaign_74b986fd:master'

const manifest = {
  execution_units: [
    { unit_id: MASTER, campaign_id: 'campaign_74b986fd', role: 'master', initial_status: 'pending' },
    {
      unit_id: CANARY, campaign_id: 'campaign_74b986fd', role: 'canary',
      canary_kind: 'mandatory', unlock_when: 'master_pass', initial_status: 'conditional',
    },
  ],
}

describe('dormantConditionalCanaries', () => {
  it('finds a conditional canary with zero journal events, naming its master', () => {
    const dormant = dormantConditionalCanaries({
      coverageManifest: manifest,
      journalEvents: [{ unit_id: MASTER, status: 'blocked' }],
    })
    expect(dormant).toEqual([{ unit_id: CANARY, master_unit_id: MASTER }])
  })

  it('is not dormant once the canary has ANY journal event — that is a real outcome', () => {
    const dormant = dormantConditionalCanaries({
      coverageManifest: manifest,
      journalEvents: [{ unit_id: CANARY, status: 'pending', reason: 'unlocked-by-master-pass' }],
    })
    expect(dormant).toEqual([])
  })

  it('never claims a master is dormant, whatever its initial status', () => {
    const dormant = dormantConditionalCanaries({ coverageManifest: manifest, journalEvents: [] })
    expect(dormant.map((d) => d.unit_id)).not.toContain(MASTER)
  })

  it('returns nothing for a v1/v2 run with no manifest', () => {
    expect(dormantConditionalCanaries({ coverageManifest: null, journalEvents: [] })).toEqual([])
  })
})

describe('synthesizeMissingResults — dormant canary branch', () => {
  const planned = [{ id: CANARY, steps_total: 4 }]

  it('renders CONDITIONAL naming the master, not blocked', () => {
    const [entry] = synthesizeMissingResults({
      plannedScenarios: planned,
      resultIds: new Set(),
      dormantCanaries: [{ unit_id: CANARY, master_unit_id: MASTER }],
    })
    expect(entry.status).toBe('conditional')
    expect(entry.status_reason).toContain(MASTER)
    expect(entry.status_reason).toMatch(/never unlocked/i)
  })

  it('drops the executor-crash speculation for that unit', () => {
    const [entry] = synthesizeMissingResults({
      plannedScenarios: planned,
      resultIds: new Set(),
      dormantCanaries: [{ unit_id: CANARY, master_unit_id: MASTER }],
    })
    expect(entry.observations.join(' ')).not.toMatch(/crash|retry-cap/i)
  })

  it('still speculates for a genuinely absent result — the branch is not a blanket excuse', () => {
    const [entry] = synthesizeMissingResults({
      plannedScenarios: [{ id: 'campaign_other:master', steps_total: 3 }],
      resultIds: new Set(),
      dormantCanaries: [],
    })
    expect(entry.status).toBe('blocked')
    expect(entry.observations.join(' ')).toMatch(/crash/i)
  })
})

describe('countScenarioStatuses', () => {
  it('tallies conditional in its own bucket, not as blocked', () => {
    const counts = countScenarioStatuses([
      { status: 'pass' }, { status: 'blocked' }, { status: 'conditional' },
    ])
    expect(counts).toMatchObject({ pass: 1, blocked: 1, conditional: 1 })
  })

  it('seeds every legal bucket so a status can never land on undefined', () => {
    const counts = countScenarioStatuses([])
    for (const key of ['pass', 'fail', 'blocked', 'unsupported', 'conditional']) {
      expect(counts[key]).toBe(0)
    }
  })

  it('counts an unsupported result as unsupported, now that #469 made it reachable', () => {
    expect(countScenarioStatuses([{ status: 'unsupported' }]).unsupported).toBe(1)
  })

  it('still funnels an off-enum status to blocked — the pass-bias guard is untouched', () => {
    expect(countScenarioStatuses([{ status: 'error' }]).blocked).toBe(1)
  })
})
