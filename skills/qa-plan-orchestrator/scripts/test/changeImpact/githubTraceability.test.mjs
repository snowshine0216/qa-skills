import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { fileURLToPath } from 'node:url'
import { TRACEABILITY_COLUMNS } from '../../lib/context/traceabilityRowContract.mjs'
import { generatorVisibleTraceabilityRows } from '../../lib/changeImpact/githubTraceability.mjs'

const PRODUCTION = fileURLToPath(new URL('../../lib/changeImpact/githubTraceability.mjs', import.meta.url))

function tableRow(values) {
  return `| ${TRACEABILITY_COLUMNS.map((name) => values[name] ?? '—').join(' | ')} |`
}

function traceabilityTable(rows) {
  return [
    '## GitHub Traceability',
    '',
    `| ${TRACEABILITY_COLUMNS.join(' | ')} |`,
    `| ${TRACEABILITY_COLUMNS.map(() => '---').join(' | ')} |`,
    ...rows.map(tableRow),
    '',
  ].join('\n')
}

const OPEN_DEFECT = {
  change_id: 'PR-1676',
  source: 'pull_request',
  state: 'open',
  component: 'report editor',
  changed_condition: 'escaped defect edit path',
  shared_consumers: '—',
  state_transition: '—',
  boundary: '—',
  surfaces: 'Library',
  regression_oracle: 're-check editor /edit once the PR lands',
}

const MERGED_FEATURE = {
  change_id: 'PR-16262',
  source: 'pull_request',
  state: 'Merged',
  component: 'grid',
  changed_condition: 'sort short-circuit',
  shared_consumers: 'shared-grid-package',
  state_transition: 'selection cleared -> restored',
  boundary: '0 vs 1 selected',
  surfaces: 'Library',
  regression_oracle: 'assert restored sort direction',
}

describe('generatorVisibleTraceabilityRows', () => {
  it('treats recorded open and merged rows as generator-visible', () => {
    const visible = generatorVisibleTraceabilityRows(traceabilityTable([OPEN_DEFECT, MERGED_FEATURE]))
    expect(visible.map((row) => row.change_id)).toEqual(['PR-1676', 'PR-16262'])
  })

  it('returns no visible rows for an empty artifact', () => {
    expect(generatorVisibleTraceabilityRows('')).toEqual([])
    expect(generatorVisibleTraceabilityRows(undefined)).toEqual([])
  })

  it('returns no visible rows for _no matching changes found_', () => {
    const empty = [
      '## GitHub Traceability',
      '',
      `| ${TRACEABILITY_COLUMNS.join(' | ')} |`,
      `| ${TRACEABILITY_COLUMNS.map(() => '---').join(' | ')} |`,
      '',
      '_no matching changes found_',
      '',
    ].join('\n')
    expect(generatorVisibleTraceabilityRows(empty)).toEqual([])
  })

  it('keeps a defect-looking open row generator-visible on live parse', () => {
    const visible = generatorVisibleTraceabilityRows(traceabilityTable([OPEN_DEFECT]))
    expect(visible).toHaveLength(1)
    expect(visible[0]).toMatchObject({ change_id: 'PR-1676', state: 'open' })
  })

  it('does not import classifyGithubPullRequest', () => {
    const source = readFileSync(PRODUCTION, 'utf8')
    expect(source).not.toMatch(/classifyGithubPullRequest/)
    expect(source).not.toMatch(/githubPrEligibility/)
  })
})
