import { rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { preflightPaths } from '../../lib/publish/causation-preflight.mjs'
import { decideIntakeMode } from '../../lib/intake/mode-routing.mjs'
import { enhancementWorkspace } from './enhancement-fixtures.mjs'

const check = (w) => preflightPaths({ ...w, runRoot: w.root })

describe('captured enhancement publish preflight', () => {
  it('accepts an evidence-backed artifact review through all existing draft/workflow gates', () => {
    const w = enhancementWorkspace()
    try { expect(check(w).toString()).toBe(w.markdown) }
    finally { rmSync(w.root, { recursive: true, force: true }) }
  })
  it('rejects an intake downgrade that drops captured Story identity', () => {
    const w = enhancementWorkspace()
    try {
      w.json('analysis/intake-decision.json', { mode: 'artifact-only', evidence: { web: ['ticket/jira.json'] },
        rationale: 'Customer enhancement Story requires artifact review; technical defect RCA is not started.', ambiguity: [] })
      expect(() => check(w)).toThrow(/intake identity/)
    } finally { rmSync(w.root, { recursive: true, force: true }) }
  })
  it.each(['Story', 'Customer enhancement', 'BI-1421', 'needs-scope-review'])('rejects lost draft identity: %s', (text) => {
    const w = enhancementWorkspace()
    try {
      writeFileSync(w.findingsPath, w.markdown.replace(text, 'redacted'))
      expect(() => check(w)).toThrow(/Enhancement draft/)
    } finally { rmSync(w.root, { recursive: true, force: true }) }
  })
  it('retains the evidence-file gate for the customer request', () => {
    const w = enhancementWorkspace()
    try {
      rmSync(join(w.root, 'ticket/jira.json'))
      expect(() => check(w)).toThrow(/snapshot|required/)
    } finally { rmSync(w.root, { recursive: true, force: true }) }
  })
  it('rejects a proven-defect claim even when the causal ledger stays unresolved', () => {
    const w = enhancementWorkspace()
    try {
      writeFileSync(w.findingsPath, w.markdown.replace('This is not a proven regression.',
        'This is a confirmed product defect. This is not a proven regression.'))
      expect(() => check(w)).toThrow(/Enhancement review cannot assert/)
    } finally { rmSync(w.root, { recursive: true, force: true }) }
  })

  it('preserves existing typed Defect artifact-only decisions without requiring new identity fields', () => {
    const w = enhancementWorkspace()
    try {
      w.json('ticket/jira.json', { ...w.snapshot, fields: { ...w.snapshot.fields, issuetype: { name: 'Defect' } } })
      w.json('analysis/intake-decision.json', decideIntakeMode({ signals: { configuration: ['ticket/jira.json'] } }))
      expect(check(w).toString()).toBe(w.markdown)
    } finally { rmSync(w.root, { recursive: true, force: true }) }
  })

})
