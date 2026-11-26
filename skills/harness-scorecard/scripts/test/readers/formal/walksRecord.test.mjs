// formal/walks.json (formal-walks/v1, SPEC formal-integration "Contracts", written by model-walks.mjs): the
// fewest short test walks that cover the target arrows. Pure. A record that breaks the contract returns problems.
import { describe, expect, it } from 'vitest'
import { walksFacts } from '../../../lib/readers/formal/walksRecord.mjs'

const step = (text, to, extra = {}) => ({ step: text, to, arrow: true, newArrow: true, case: 'TC-17', ...extra })
const walk = (patch = {}) => ({
  id: 'W1', fixture: [{ path: 'ext.setting', value: '"report"' }], start: 'Report closed',
  steps: [step('you open the editor URL', 'Editor paused, matches saved', { arrow: false, newArrow: false, case: null }), step('you choose Remove from Report in the menu', 'Editor paused, matches saved, Report Objects changed (unsaved)')],
  ...patch,
})
const record = (patch = {}) => ({
  schema: 'formal-walks/v1', at: '2026-11-25T12:00:00Z', module: 'XButtonRemoveOnBase', target: 'cases', maxSteps: 12,
  graphStates: 229095, targetArrows: 62, coveredArrows: 61, walks: [walk()], uncovered: [{ from: 'A', step: 's', to: 'B' }], ...patch,
})

describe('walksFacts', () => {
  it('the walk set: target, sizes, each walk with its fixture, start and steps, and the arrows no walk covers', () => {
    expect(walksFacts(record(), 'BCIN-6386-formal')).toEqual({
      facts: {
        kind: 'walks', folder: 'BCIN-6386-formal', at: '2026-11-25T12:00:00Z', module: 'XButtonRemoveOnBase', target: 'cases', maxSteps: 12,
        graphStates: 229095, targetArrows: 62, coveredArrows: 61,
        walks: [{
          id: 'W1', fixture: [{ path: 'ext.setting', value: '"report"' }], start: 'Report closed',
          steps: [
            { step: 'you open the editor URL', to: 'Editor paused, matches saved', arrow: false, newArrow: false, case: null },
            { step: 'you choose Remove from Report in the menu', to: 'Editor paused, matches saved, Report Objects changed (unsaved)', arrow: true, newArrow: true, case: 'TC-17' },
          ],
        }],
        uncovered: [{ from: 'A', step: 's', to: 'B' }],
      },
    })
  })

  it('unknown sizes read null; a walk with no fixture or start reads [] and null', () => {
    const { facts } = walksFacts(record({ graphStates: undefined, targetArrows: null, coveredArrows: null, uncovered: undefined, walks: [walk({ fixture: undefined, start: undefined })] }), 'F-1')
    expect(facts).toMatchObject({ graphStates: null, targetArrows: null, coveredArrows: null, uncovered: [], walks: [{ fixture: [], start: null }] })
  })

  it.each([
    [{ schema: 'formal-walks/v0' }, 'schema: expected formal-walks/v1'],
    [{ target: 'some' }, 'target: not cases, all or null'],
    [{ coveredArrows: 63 }, 'coveredArrows: more than targetArrows'],
    [{ maxSteps: -1 }, 'maxSteps: not a count or null'],
    [{ walks: [walk({ id: '' })] }, 'walks: not [{ id, fixture, start, steps }]'],
    [{ walks: [walk({ steps: [step('x', 'y', { newArrow: 'yes' })] })] }, 'walks: not [{ id, fixture, start, steps }]'],
    [{ walks: [walk({ steps: [step('x', 'y', { case: 7 })] })] }, 'walks: not [{ id, fixture, start, steps }]'],
    [{ uncovered: [{ from: 'A' }] }, 'uncovered: not [{ from, step, to }]'],
  ])('a record that breaks the contract %j is refused', (patch, problem) => {
    expect(walksFacts(record(patch), 'F-1')).toEqual({ problems: [problem] })
  })
})
