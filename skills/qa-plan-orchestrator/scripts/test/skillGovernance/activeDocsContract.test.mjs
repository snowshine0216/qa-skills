// Active-document contract (drift-remediation plan §1.1, §4.1, §4.2, §5).
//
// These pin LOAD-BEARING FACTS — phase membership and order, CLI option
// coverage, architectural status statements, governance owners — not paragraph
// wording. Prose is free to change; the enumerated facts are not.
//
// Scope discipline: the checks parse bounded sections or explicit contract
// markers. They never ban a word repository-wide, because ADR history and test
// descriptions legitimately quote superseded terminology, and a global word ban
// would make recording history impossible.
//
// Frontmatter is deliberately NOT checked here — skillFrontmatterContract.test.mjs
// is its sole owner.

import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repoRoot } from '../../../../../test-support/testRoots.mjs'

const REPO_ROOT = repoRoot()
const SKILL_ROOT = join(REPO_ROOT, 'skills', 'qa-plan-orchestrator')

const read = (...parts) => readFileSync(join(...parts), 'utf8')

const SKILL_MD = read(SKILL_ROOT, 'SKILL.md')
const CONTEXT_MD = read(REPO_ROOT, 'CONTEXT.md')
const GOVERNANCE_MD = read(SKILL_ROOT, 'references', 'docs-governance.md')

/** Text of a markdown section: from a heading matching `headingRe` to the next heading of the same or higher level. */
function section(markdown, headingRe) {
  const lines = markdown.split('\n')
  const start = lines.findIndex((l) => headingRe.test(l))
  if (start === -1) return null
  const level = (lines[start].match(/^#+/) ?? ['#'])[0].length
  const rest = lines.slice(start + 1)
  const endRel = rest.findIndex((l) => {
    const m = l.match(/^(#+)\s/)
    return m !== null && m[1].length <= level
  })
  return (endRel === -1 ? rest : rest.slice(0, endRel)).join('\n')
}

// ---- governance owners --------------------------------------------------

describe('active governance names only existing owners', () => {
  // Backticked paths in the governance doc, minus glob patterns and the
  // deliberate prose reference to the removed names.
  const REMOVED_PHANTOMS = ['reference.md', 'references/qa-plan-contract.md', 'evals/evals.json']

  it('the freshness table and ownership model do not assign ownership to missing files', () => {
    const freshness = section(GOVERNANCE_MD, /^## Docs Freshness/)
    const ownership = section(GOVERNANCE_MD, /^## Ownership model/)
    // Without these, renaming either heading makes the scan run over an empty
    // string and pass while checking nothing.
    expect(freshness, 'the Docs Freshness section is gone or renamed').not.toBeNull()
    expect(ownership, 'the Ownership model section is gone or renamed').not.toBeNull()
    const owners = [...freshness.split('\n'), ...ownership.split('\n')]
    const missing = []
    for (const line of owners) {
      for (const m of line.matchAll(/`([^`*]+\.(?:md|json))`/g)) {
        const rel = m[1]
        // Repository-root-relative entries are written with a ../../ prefix.
        const candidate = rel.startsWith('../../')
          ? join(REPO_ROOT, rel.replace('../../', ''))
          : join(SKILL_ROOT, rel)
        if (!existsSync(candidate)) missing.push(rel)
      }
    }
    expect(missing).toEqual([])
  })

  it('the phantom owners are not reintroduced as ownership assignments', () => {
    const freshness = section(GOVERNANCE_MD, /^## Docs Freshness/)
    const ownership = section(GOVERNANCE_MD, /^## Ownership model/)
    expect(freshness).not.toBeNull()
    expect(ownership).not.toBeNull()
    const assignments = [freshness, ownership].join('\n')
    for (const phantom of REMOVED_PHANTOMS) {
      expect(assignments).not.toContain(`\`${phantom}\``)
    }
  })

  it('governance records the authority precedence the plan established', () => {
    const precedence = section(GOVERNANCE_MD, /^## Authority precedence/)
    expect(precedence).not.toBeNull()
    expect(precedence).toMatch(/ADR/)
    expect(precedence).toMatch(/SKILL\.md/)
    expect(precedence).toMatch(/CONTEXT\.md/)
  })
})

// ---- architectural status statements ------------------------------------

describe('active operator docs describe current architecture', () => {
  it('does not present the removed CDP/script-side browser probe as current behavior', () => {
    // ADR 0026 replaced the script-side CDP probe with an agent-driven two-tier
    // probe. Scoped to the active operator docs; ADR history may still describe
    // what was removed.
    for (const [label, doc] of [['SKILL.md', SKILL_MD], ['CONTEXT.md', CONTEXT_MD]]) {
      expect(doc, `${label} still names the CDP port`).not.toMatch(/9222/)
      expect(doc, `${label} still names FQPO_CDP_URL`).not.toMatch(/FQPO_CDP_URL/)
      expect(doc, `${label} still names figmaCapture.mjs`).not.toMatch(/figmaCapture\.mjs/)
    }
  })

  it('does not describe Phase 4.5 as owning a catalog-reindex preflight', () => {
    const xf = section(SKILL_MD, /^## Phase 4\.5 XF Audit Defaults/)
    expect(xf).not.toBeNull()
    // Phase 0 owns the refresh; retrieval keeps only a staleness backstop.
    expect(xf).toMatch(/Phase 0/)
    expect(xf).toMatch(/staleness/i)
    // The unreachable clause: 4.5 no longer owns a reindex, so an escape hatch
    // cannot meaningfully decline to downgrade "reindex failures".
    expect(xf).not.toMatch(/downgrade\s+reindex\s+failures/i)
  })

  it('describes capability fetch as default-on and the summarizer as live-dispatched', () => {
    const lane = section(SKILL_MD, /^## Capability evidence lane/)
    expect(lane).not.toBeNull()
    expect(lane).toMatch(/default-ON|default-on/)
    expect(lane).not.toMatch(/currently opt-in|remains opt-in|is opt-in/i)
  })

  it('does not carry the 2026-07-17 failed-canary narrative in the operator contract', () => {
    // Retained in ADR 0025 and dated delivery history; removed from the
    // operator-facing contract, where it read as current status.
    expect(SKILL_MD).not.toMatch(/CANARY_NO_GROUNDED_ARTIFACT/)
    expect(SKILL_MD).not.toMatch(/Honest status of the fetch lane/)
  })
})

// ---- milestone / execution-contract operational facts (Task 8) -----------

describe('operator docs pin the milestone and execution-contract facts', () => {
  it('SKILL.md names the four evidence states and the rollout modes exactly', () => {
    const contracts = section(SKILL_MD, /^## Risk, Evidence, and Value Contracts/)
    expect(contracts, 'the Risk/Evidence/Value contracts section is gone or renamed').not.toBeNull()
    for (const state of ['available', 'legitimately_empty', 'pre_implementation', 'unavailable']) {
      expect(contracts).toContain(state)
    }
    const sidecar = section(SKILL_MD, /^## Execution Contract Sidecar/)
    expect(sidecar).not.toBeNull()
    expect(sidecar).toMatch(/off \| shadow \| enforce/)
    expect(sidecar).toMatch(/execution_contract_schema_version: 4/)
    expect(sidecar).toMatch(/browser_coverage_contract_version: 3/)
  })

  it('SKILL.md records the amplification formula thresholds', () => {
    const sidecar = section(SKILL_MD, /^## Execution Contract Sidecar/)
    expect(sidecar).toMatch(/<=\s*1\.5/)
    expect(sidecar).toMatch(/<=\s*2\.0/)
  })

  it('SKILL.md states API-route is not a client skip and unit-coverage suggestions are additional', () => {
    const simplified = section(SKILL_MD, /^### Dynamic-template-v5/)
    expect(simplified, 'the simplified generator section is gone or renamed').not.toBeNull()
    expect(simplified).toContain('API-route is evidence origin, not a client skip')
    expect(simplified).toContain('unit-coverage suggestions are additional')
    expect(simplified).toContain('Core Functional Flows')
    expect(simplified).toMatch(/hide-gate|Out of Scope/i)
    expect(simplified).toMatch(/type: replace/)
  })

  it('governance names the three milestone exit authorities and forbids self-approval', () => {
    const milestones = section(GOVERNANCE_MD, /^## Milestone approval authorities/)
    expect(milestones, 'the Milestone approval authorities section is gone or renamed').not.toBeNull()
    expect(milestones).toMatch(/Planner maintainer/i)
    expect(milestones).toMatch(/Browser-test maintainer/i)
    expect(milestones).toMatch(/Knowledge curator/i)
    expect(milestones).toMatch(/independent QA architect/i)
    expect(milestones).toMatch(/none is self-approvable|not self-approvable/i)
    expect(milestones).toMatch(/never rolls back Milestone A/i)
  })

  it('the milestone scorecard the docs point at exists', () => {
    expect(existsSync(join(SKILL_ROOT, 'benchmarks', 'defect-recall', 'MILESTONES.md'))).toBe(true)
  })
})

// ---- CONTEXT.md glossary ------------------------------------------------

describe('CONTEXT.md glossary reflects current behavior', () => {
  it('attributes catalog refresh to Phase 0 with a retrieval staleness backstop', () => {
    expect(CONTEXT_MD).toMatch(/Phase 0/)
    expect(CONTEXT_MD).not.toMatch(/Phase 4\.5 (?:auto-)?reindex(?:es)?/i)
  })

  it('does not attribute a catalog_reindex_failed source to the XF audit', () => {
    // Bounded, not a word ban: naming the retired source while explaining that
    // it is retired is useful to an operator holding an old xf_audit.json. What
    // is rejected is presenting it as a CURRENT reservoir_failure source, so
    // every surviving mention must be marked as historical on its own line.
    const HISTORICAL = /\b(former|formerly|no longer|retired|removed|moved to Phase 0)\b/i
    const unmarked = CONTEXT_MD.split('\n')
      .filter((line) => line.includes('catalog_reindex_failed') && !HISTORICAL.test(line))
    expect(unmarked).toEqual([])
  })

  it('names exactly the three reservoir_failure sources the XF audit can still emit', () => {
    const CURRENT = ['retrieve_threw', 'retrieval_returned_unavailable', 'reservoir_projection_invalid']
    for (const source of CURRENT) {
      expect(CONTEXT_MD, `CONTEXT.md no longer documents the ${source} source`).toContain(source)
    }
    // The "exactly" half: any other `reservoir_failure.source:` value documented
    // as current would otherwise slip in unnoticed, which is how the retired
    // catalog_reindex_failed source survived in the first place.
    const documented = new Set(
      [...CONTEXT_MD.matchAll(/source[`'\": ]+([a-z_]+)/g)].map((m) => m[1]),
    )
    const unexpected = [...documented].filter(
      (v) => v.endsWith('_failed') || v.endsWith('_invalid') || v.endsWith('_threw') || v.endsWith('_unavailable'),
    ).filter((v) => !CURRENT.includes(v) && v !== 'catalog_reindex_failed')
    expect(unexpected).toEqual([])
  })

  it('describes the UX preflight as agent-driven with no CDP port', () => {
    // Scoped to the preflight entry: a stray "agent-driven" anywhere else in a
    // 560-line glossary would otherwise satisfy this.
    const entry = CONTEXT_MD.split('\n').find((l) => l.includes('deterministic phase-0.5 step'))
    expect(entry, 'the UX evidence preflight glossary entry is gone or reworded').toBeTruthy()
    expect(entry).toMatch(/agent-driven|agent driven/i)
    expect(entry).toMatch(/no CDP port|two-tier/i)
  })
})
