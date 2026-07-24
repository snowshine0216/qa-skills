import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildPreRequisitesSection } from '../../lib/phaseDescriptions/phase4aEvidenceSections.mjs'
import { FIXTURE_NAMING_BLOCK } from '../../lib/promptDrafting/authoringPromptBlocks.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const SKILL_ROOT = join(__dirname, '..', '..', '..')

// Checklist 4, Task 6: the deterministic gates added in Tasks 4/5 are only
// reachable if the AUTHORING side is taught the grammar and the REVIEW side is
// taught what to do with the advisories they route. These tests pin that the
// three annotation forms and the reviewer's fallback duty stay documented.

describe('Phase 4a Pre-Requisites section — capability annotation grammar', () => {
  const section = buildPreRequisitesSection()

  it('teaches all three annotation forms verbatim', () => {
    expect(section).toContain('Fixture:')
    expect(section).toContain('Provides fixture capabilities:')
    expect(section).toContain('Requires fixture capabilities:')
  })

  it('pins axis-cardinality as the one numeric token with its two operators', () => {
    expect(section).toContain('axis-cardinality=')
    expect(section).toContain('axis-cardinality>=')
  })

  it('states that annotations are metadata, never executable steps', () => {
    expect(section).toMatch(/metadata/i)
    expect(section).toMatch(/never.*step|not.*executable step/i)
  })
})

describe('FIXTURE_NAMING_BLOCK — requires/provides binding duty', () => {
  it('tells the drafter that axis/layout scenarios must declare Requires fixture capabilities', () => {
    expect(FIXTURE_NAMING_BLOCK).toContain('Requires fixture capabilities:')
    expect(FIXTURE_NAMING_BLOCK).toMatch(/axis|layout/i)
  })

  it('tells the drafter the requirement must bind to a fixture that declares Provides', () => {
    expect(FIXTURE_NAMING_BLOCK).toContain('Provides fixture capabilities:')
  })
})

describe('Phase 5a review rubric — fixture-capability guard', () => {
  const rubric = readFileSync(join(SKILL_ROOT, 'references', 'review-rubric-phase5a.md'), 'utf8')

  it('carries a fixture-capability guard section', () => {
    expect(rubric).toContain('### Fixture-capability guard')
  })

  it('tells the reviewer to judge the unknown-cardinality advisories and not re-litigate deterministic failures', () => {
    expect(rubric).toMatch(/advisor/i)
    expect(rubric).toContain('axis-cardinality')
    expect(rubric).toMatch(/deterministic/i)
  })
})

describe('phase4a contract reference — annotation grammar', () => {
  const contract = readFileSync(join(SKILL_ROOT, 'references', 'phase4a-contract.md'), 'utf8')

  it('documents the three annotation forms', () => {
    expect(contract).toContain('Provides fixture capabilities:')
    expect(contract).toContain('Requires fixture capabilities:')
  })
})
