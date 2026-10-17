import { rmSync, writeFileSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { preflightPaths } from '../../lib/publish/causation-preflight.mjs'
import { compactDraft } from '../draft/compact-draft.mjs'
import { enhancementWorkspace } from './enhancement-fixtures.mjs'

const temps = []
afterEach(() => { for (const root of temps.splice(0)) rmSync(root, { recursive: true, force: true }) })
function workspace({ summary = 'Live reproduction was not performed.', decision } = {}) {
  const w = enhancementWorkspace()
  temps.push(w.root)
  const markdown = compactDraft({ artifactOnly: true,
    title: '## BI-1421 — Grouped visualizations',
    summary: `BI-1421 Story · Customer enhancement. needs-scope-review: Missing confirmed ownership. ${summary} This is not a proven regression.`,
    sections: { Environment: 'Captured Google Sheets request reviewed; no environment login was used.',
      'In-house reproduction decision': decision ?? 'Skipped for configuration evidence; review the captured request instead.',
      'Assessment and next action': 'Ownership remains unconfirmed. Needs scope review should confirm requested grouping; no runtime verification is claimed.\n1. Confirm scope and assign an owner for supported capability review.' },
  }).replace(/### Code-path finding[\s\S]*?(?=### Assessment)/, '')
  writeFileSync(w.findingsPath, markdown)
  return w
}

describe('artifact-only reproduction claims at full publish preflight', () => {
  it('rejects an unqualified live reproduction summary despite a coherent skip decision', () => {
    const w = workspace({ summary: 'Reproduced successfully in-house.' })
    expect(() => preflightPaths(w)).toThrow(/contract|reproduction/i)
  })
  it('requires a reason rather than merely saying no test was performed', () => {
    const w = workspace({ decision: 'Reproduction was skipped. No test was performed.' })
    expect(() => preflightPaths(w)).toThrow(/contract|reason/i)
  })
  it.each([
    'Skipped because the captured request is configuration-only; review the request instead.',
    'Skipped due to unavailable customer credentials; request access before testing.',
    'Skipped because access is missing.',
    'Reproduction was skipped for customer enhancement artifact review; scope needs confirmation.',
  ])('accepts a natural reason: %s', (decision) => {
    expect(() => preflightPaths(workspace({ decision }))).not.toThrow()
  })
  it.each([
    'The issue was not reproduced in-house; no live test was performed.',
    'Previously customer-reported as reproduced in-house; no agent live reproduction was performed.',
  ])('preserves qualified wording: %s', (summary) => {
    expect(() => preflightPaths(workspace({ summary }))).not.toThrow()
  })
})
