import { describe, expect, it } from 'vitest'
import {
  buildBacktestJiraBlock,
  buildBacktestGithubBlock,
} from '../../lib/promptDrafting/backtestCutoffPromptBlocks.mjs'

const EXCLUSIONS = {
  status: 'ok',
  asOf: '2026-07-19',
  excludeDefects: false,
  excludedKeys: ['BCIN-9138', 'BCIN-9165', 'DOC-832'],
  includedKeys: ['BCDA-10608', 'BCDS-3814', 'BCIN-7815', 'BCIN-8194', 'BCIN-9107'],
  unresolved: [],
  failures: [],
  rows: [],
}

const OFF = { status: 'off', excludedKeys: [], includedKeys: [], unresolved: [], failures: [] }

describe('the default path emits nothing at all', () => {
  it('returns an empty string for both blocks when no backtest mode is active', () => {
    expect(buildBacktestJiraBlock(OFF)).toBe('')
    expect(buildBacktestGithubBlock(OFF)).toBe('')
    expect(buildBacktestJiraBlock(undefined)).toBe('')
    expect(buildBacktestGithubBlock(null)).toBe('')
  })

  it('emits nothing when a backtest resolved zero exclusions — there is nothing to say', () => {
    const clean = { ...EXCLUSIONS, excludedKeys: [] }
    expect(buildBacktestJiraBlock(clean)).toBe('')
    expect(buildBacktestGithubBlock(clean)).toBe('')
  })
})

describe('buildBacktestJiraBlock — insertion point 2, the prose leak', () => {
  const block = buildBacktestJiraBlock(EXCLUSIONS)

  it('names every excluded key as a literal', () => {
    for (const key of EXCLUSIONS.excludedKeys) expect(block).toContain(key)
    expect(block).toContain('2026-07-19')
  })

  it('countermands the standing order to write each defect root cause and regression risk', () => {
    // phase1JiraRequirements orders "For EACH internal defect: note the root
    // cause and regression risk". That prose is the more direct leak of the
    // two — scrubbing the key set while leaving the lessons in the artifact
    // is a half-measure.
    expect(block).toMatch(/root cause/i)
    expect(block).toMatch(/do NOT|MUST NOT/)
  })

  it('keeps the excluded keys in the inventory table, marked, rather than dropping the rows', () => {
    expect(block).toMatch(/keep .*\brow\b/i)
    expect(block).toContain('excluded')
    // A shrunken table makes a leaky run and a clean run indistinguishable
    // after the fact, which is the failure mode the whole change prevents.
    expect(block).toMatch(/do NOT (drop|delete|omit|remove)/i)
  })

  it('mandates the two new columns so the artifact is self-describing', () => {
    expect(block).toContain('created')
    expect(block).toContain('excluded')
  })

  it('requires mutable Jira content to carry time/provenance and quarantines post-cutoff rows', () => {
    expect(block).toContain('observed_at')
    expect(block).toContain('provenance')
    expect(block).toMatch(/quarantine/i)
    expect(block).toMatch(/description revision/i)
    expect(block).toMatch(/comment/i)
  })
})

describe('buildBacktestGithubBlock — insertion point 1, the search set', () => {
  const block = buildBacktestGithubBlock(EXCLUSIONS)

  it('names the excluded keys and forbids searching them', () => {
    for (const key of EXCLUSIONS.excludedKeys) expect(block).toContain(key)
    expect(block).toMatch(/do NOT search|MUST NOT search/i)
  })

  it('cancels the "floor, not the ceiling" licence for excluded keys specifically', () => {
    // The standing github prompt says to treat the dispatch key list as a
    // floor and to search any extra key the inventory names. Under a cutoff
    // that licence would re-admit every excluded key, so it has to be revoked
    // by name rather than merely narrowed.
    expect(block).toMatch(/floor/i)
    expect(block).toMatch(/even if|even when/i)
  })

  it('requires an audit row per excluded key rather than a silent omission', () => {
    expect(block).toContain('## Keys Searched')
    expect(block).toMatch(/searched\s*=\s*`?no`?|`no`/)
    expect(block).toMatch(/backtest_excluded/)
  })

  it('requires code-adjacency evidence to carry its source key creation date', () => {
    expect(block).toContain('source_key')
    expect(block).toContain('source_key_created')
    expect(block).toMatch(/code.adjacency/i)
    expect(block).toMatch(/quarantine/i)
  })
})

describe('unresolved and failed states are stated in the prompt, not hidden', () => {
  it('warns in-prompt when some tree members could not be date-checked', () => {
    const partial = { ...EXCLUSIONS, status: 'partial', unresolved: ['BCIN-9999'] }
    expect(buildBacktestGithubBlock(partial)).toMatch(/BCIN-9999/)
    expect(buildBacktestGithubBlock(partial)).toMatch(/could not be verified|not verified/i)
    expect(buildBacktestJiraBlock(partial)).toMatch(/BCIN-9999/)
  })

  it('states the type-only fallback when the run has no cutoff', () => {
    const typeOnly = { ...EXCLUSIONS, asOf: null, excludeDefects: true }
    expect(buildBacktestGithubBlock(typeOnly)).toMatch(/exclude-defects/)
    expect(buildBacktestGithubBlock(typeOnly)).not.toMatch(/after the null cutoff/)
  })
})
