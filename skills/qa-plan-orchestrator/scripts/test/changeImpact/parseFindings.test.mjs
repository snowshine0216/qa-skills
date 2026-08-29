import { describe, expect, it } from 'vitest'
import { parseFindings } from '../../lib/changeImpact/parseFindings.mjs'
import { insertChangeImpactSection, renderFindings } from '../../lib/changeImpact/renderFindings.mjs'

const ROW = {
  change_id: 'PR-1655',
  kind: 'unbound-oracle',
  subject: 'executionTime / L LTS',
  mint: 'regression_oracle',
  state: 'merged',
  status: 'block',
  covers: '[happy-path] First Library open of a grid report shows Last Updated in the existing bottom bar; [happy-path] First Library open of a grid report in authoring shows Last Updated in the existing bottom bar',
  reason: 'stand-in-oracle',
}

const PLAN_SHELL = [
  '## Source Traceability Audit',
  '',
  '| source_family | disposition |',
  '|---|---|',
  '| github | used |',
  '',
  '## Journey Synthesis Table',
  '',
  '| journey_name |',
  '|---|',
].join('\n')

describe('parseFindings', () => {
  it('round-trips a rendered table including semicolon-separated covers', () => {
    const plan = insertChangeImpactSection(PLAN_SHELL, renderFindings([ROW]))
    expect(parseFindings(plan)).toEqual({
      present: true,
      empty: false,
      parseable: true,
      rows: [ROW],
    })
  })

  it('parses the empty-state sentence', () => {
    const plan = insertChangeImpactSection(PLAN_SHELL, renderFindings([]))
    expect(parseFindings(plan)).toEqual({
      present: true,
      empty: true,
      parseable: true,
      rows: [],
    })
  })

  it('reports missing heading', () => {
    expect(parseFindings(PLAN_SHELL)).toEqual({
      present: false,
      empty: false,
      parseable: false,
      rows: [],
    })
  })

  it('reports an unparseable table', () => {
    const plan = `${PLAN_SHELL}\n## Change-impact findings\n\n| nope |\n`
    expect(parseFindings(plan)).toMatchObject({
      present: true,
      empty: false,
      parseable: false,
      rows: [],
    })
  })
})
