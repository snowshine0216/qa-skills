import { describe, expect, it } from 'vitest'
import { generatorVisibleTraceabilityRows } from '../../lib/changeImpact/githubTraceability.mjs'
import { mintFindings } from '../../lib/changeImpact/mintFindings.mjs'
import {
  LIBRARY_REPORT_MATRIX,
  PR_1655_STATE_TRANSITION,
  pr13466Row,
  pr1655Row,
  traceabilityTable,
} from './fixtures/traceabilityTable.mjs'

const kindsOf = (atoms, kind) => atoms.filter((atom) => atom.kind === kind)
const subjectsOf = (atoms, kind) => kindsOf(atoms, kind).map((atom) => atom.subject)

function mintFrom(rows, matrix = LIBRARY_REPORT_MATRIX) {
  return mintFindings(generatorVisibleTraceabilityRows(traceabilityTable(rows)), matrix)
}

describe('mintFindings', () => {
  it('does not mint from placeholder cells', () => {
    const atoms = mintFrom([pr1655Row({
      surfaces: '—',
      state_transition: '-',
      regression_oracle: 'n/a',
      changed_condition: 'none',
      boundary: 'null',
    })])
    expect(atoms).toEqual([])
  })

  it('does not mint collapsed-transition from a PR-1655 store-copy state_transition', () => {
    const atoms = mintFrom([pr1655Row()])
    expect(subjectsOf(atoms, 'collapsed-transition')).toEqual([])
    expect(atoms.some((atom) => atom.kind === 'collapsed-transition')).toBe(false)
  })

  it('mints collapsed-transition from distinct user-facing transitions joined by or', () => {
    const atoms = mintFrom([pr1655Row({
      state_transition: 'report filter applied or selector changed',
      surfaces: '—',
      regression_oracle: '—',
      changed_condition: '—',
      boundary: '—',
    })])
    expect(kindsOf(atoms, 'collapsed-transition')).toEqual([
      {
        change_id: 'PR-1655',
        kind: 'collapsed-transition',
        subject: 'report filter applied',
        mint: 'state_transition',
        state: 'merged',
      },
      {
        change_id: 'PR-1655',
        kind: 'collapsed-transition',
        subject: 'selector changed',
        mint: 'state_transition',
        state: 'merged',
      },
    ])
  })

  it('mints named-coordinate-drop token/mode pairs from Library-Report editor and consumption surfaces', () => {
    const atoms = mintFrom([pr1655Row({
      state_transition: '—',
      regression_oracle: '—',
      changed_condition: '—',
      boundary: '—',
    })])
    expect(kindsOf(atoms, 'named-coordinate-drop')).toEqual([
      {
        change_id: 'PR-1655',
        kind: 'named-coordinate-drop',
        subject: 'Library-Report/authoring',
        mint: 'surfaces',
        state: 'merged',
      },
      {
        change_id: 'PR-1655',
        kind: 'named-coordinate-drop',
        subject: 'Library-Report/consumption',
        mint: 'surfaces',
        state: 'merged',
      },
    ])
  })

  it('mints Library-Report/consumption plus off-menu iServer from PR-13466 surfaces', () => {
    const atoms = mintFrom([pr13466Row({
      regression_oracle: '—',
      changed_condition: '—',
      boundary: '—',
    })])
    expect(subjectsOf(atoms, 'named-coordinate-drop')).toEqual([
      'Library-Report/consumption',
      'iServer',
    ])
  })

  it('does not invent a token that is not on platform_matrix', () => {
    const atoms = mintFrom([pr1655Row({
      surfaces: 'Workstation report editor',
      state_transition: '—',
      regression_oracle: '—',
      changed_condition: '—',
      boundary: '—',
    })])
    expect(subjectsOf(atoms, 'named-coordinate-drop').every((subject) => !subject.startsWith('Workstation-'))).toBe(true)
    expect(subjectsOf(atoms, 'named-coordinate-drop')).toEqual(['Workstation report editor'])
  })

  it('mints unbound-oracle subject executionTime / L LTS from the PR-1655 regression_oracle', () => {
    const atoms = mintFrom([pr1655Row({
      surfaces: '—',
      changed_condition: '—',
    })])
    expect(kindsOf(atoms, 'unbound-oracle')).toEqual([
      {
        change_id: 'PR-1655',
        kind: 'unbound-oracle',
        subject: 'executionTime / L LTS',
        mint: 'regression_oracle',
        state: 'merged',
      },
    ])
  })

  it('mints unexercised-fallback pause branch from PR-1655 changed_condition', () => {
    const atoms = mintFrom([pr1655Row({
      surfaces: '—',
      state_transition: '—',
      regression_oracle: '—',
      boundary: '—',
    })])
    expect(kindsOf(atoms, 'unexercised-fallback')).toContainEqual({
      change_id: 'PR-1655',
      kind: 'unexercised-fallback',
      subject: 'pause mode still returns before that branch',
      mint: 'changed_condition',
      state: 'merged',
    })
  })

  it('dedups (change_id, kind, subject) and lowercases state', () => {
    const atoms = mintFrom([
      pr1655Row({ state: 'Merged', surfaces: 'Library report editor', regression_oracle: '—', changed_condition: '—', boundary: '—', state_transition: '—' }),
      pr1655Row({ state: 'MERGED', surfaces: 'Library report editor', regression_oracle: '—', changed_condition: '—', boundary: '—', state_transition: '—' }),
    ])
    expect(kindsOf(atoms, 'named-coordinate-drop')).toEqual([
      {
        change_id: 'PR-1655',
        kind: 'named-coordinate-drop',
        subject: 'Library-Report/authoring',
        mint: 'surfaces',
        state: 'merged',
      },
    ])
  })

  it('keeps open state on open rows and never uses the store-copy cell as a second mint', () => {
    const atoms = mintFrom([pr1655Row({
      state: 'open',
      surfaces: '—',
      regression_oracle: '—',
      changed_condition: '—',
      boundary: '—',
      state_transition: PR_1655_STATE_TRANSITION,
    })])
    expect(atoms).toEqual([])
  })
})
