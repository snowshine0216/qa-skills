import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { selectedSiblingArtifactAbsolutePaths, siblingPlansBlock, siblingPlansDisabled, capabilityBlock, modeStateBankBlock, valueEquivalenceBlock } from '../../lib/spine/spineResolverPromptBlocks.mjs'
import { buildSpineResolverPrompt } from '../../lib/spine/spineResolverInputs.mjs'

const REF = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'references')

// Focused pin of the physical-home import surface (spineResolverInputs.test.mjs
// already exercises full prompt-assembly behavior via buildSpineResolverPrompt).
describe('spineResolverPromptBlocks (leaf module)', () => {
  it('selectedSiblingArtifactAbsolutePaths degrades to [] for a null manifest', () => {
    expect(selectedSiblingArtifactAbsolutePaths(null, '/repo')).toEqual([])
  })

  it('selectedSiblingArtifactAbsolutePaths returns only usable selected artifacts', () => {
    const manifest = {
      artifacts: [
        { artifact_id: 'a1', path: 'x/a1.md', status: 'usable' },
        { artifact_id: 'a2', path: 'x/a2.md', status: 'failed' },
      ],
      selected: [{ artifact_ids: ['a1', 'a2'] }],
    }
    expect(selectedSiblingArtifactAbsolutePaths(manifest, '/repo')).toEqual(['/repo/x/a1.md'])
  })

  it('siblingPlansBlock reports "no sibling plans" when nothing is selected', () => {
    const block = siblingPlansBlock({ featureId: 'F1', runDir: '/run', siblingManifest: null, repoRoot: '/repo' })
    expect(block.join(' ')).toMatch(/no sibling plans selected/)
  })

  it('capabilityBlock returns [] without a slug, else the citation-contract lines', () => {
    expect(capabilityBlock({ capabilityMatrixPaths: ['p.md'], capabilitySlug: null })).toEqual([])
    const block = capabilityBlock({ capabilityMatrixPaths: ['p.md'], capabilitySlug: 'advanced-sort' })
    expect(block.join(' ')).toMatch(/capability:advanced-sort#<stanza-id>/)
  })

  it('gives sibling evidence a complete dimension example and rejects uncited use', () => {
    const text = siblingPlansBlock({
      featureId: 'F1',
      runDir: '/run',
      repoRoot: '/repo',
      siblingManifest: {
        selected: [{ artifact_ids: ['123456789#page'] }],
        artifacts: [{ artifact_id: '123456789#page', path: 'a.md', status: 'usable' }],
      },
    }).join('\n')
    expect(text).toContain('"id"')
    expect(text).toContain('"values"')
    expect(text).toContain('"source": "sibling:123456789#page — <why>"')
    expect(text).toMatch(/rejected/i)
  })
})

// Task 3: the conditional mode-state bank + Workstation route modeling.
describe('modeStateBankBlock (Task 3)', () => {
  const text = modeStateBankBlock().join('\n')

  it('instructs consulting the bank for EVERY feature but emitting only applicable state risks', () => {
    expect(text).toMatch(/mode-state bank/i)
    expect(text).toMatch(/even when no defect or PR names the state/i)
    expect(text).toMatch(/applies_when/)
  })

  it('teaches the two capability-specific Workstation routes', () => {
    expect(text).toContain('workstation_via_webstation')
    expect(text).toContain('workstation_native_editor')
    expect(text).toMatch(/parity/i)
  })

  it('is wired into buildSpineResolverPrompt', () => {
    const prompt = buildSpineResolverPrompt({ featureId: 'X1', runDir: '/run', decision: {} })
    expect(prompt).toContain('workstation_via_webstation')
    expect(prompt).toMatch(/mode-state bank/i)
  })
})

// Task 4B: value equivalence and criticality metadata.
describe('valueEquivalenceBlock (Task 4B)', () => {
  const text = valueEquivalenceBlock().join('\n')

  it('teaches the exact per-value shape fields and the three roles', () => {
    for (const field of ['class_id', 'role', 'equivalence_status', 'promotion_reasons', 'collapsed_into', 'covered_by_class', 'boundaries', 'feasibility', 'observability']) {
      expect(text, field).toContain(field)
    }
    expect(text).toMatch(/representative \| promoted \| collapsed/)
  })

  it('carries the four promotion reason codes and the registry read scope', () => {
    for (const code of ['R1', 'R2', 'R3', 'R4']) expect(text, code).toContain(code)
    expect(text).toContain('references/value-boundary-classes.md')
    expect(text).toMatch(/active/i)
    expect(text).toMatch(/feature-local/i)
  })

  it('requires a shared-code-path citation plus an authorable, observable representative for every collapse', () => {
    expect(text).toMatch(/shared[- ](code[- ])?path/i)
    expect(text).toMatch(/authorable/i)
    expect(text).toMatch(/observab/i)
  })

  it('teaches that API-only routes do not skip a client journey when authoring_surfaces include Library', () => {
    expect(text).toContain('Library')
    expect(text).toMatch(/API-only `routes` do not skip a client journey/)
    expect(text).toContain('unit-coverage suggestions are additional')
  })

  it('requires dimension values to be user-visible product language, never implementation identifiers', () => {
    expect(text).toMatch(/user-visible product language/)
    expect(text).toContain('SetTemplate')
    expect(text).toContain('editInLibraryWeb')
  })

  it('is wired into buildSpineResolverPrompt', () => {
    const prompt = buildSpineResolverPrompt({ featureId: 'X1', runDir: '/run', decision: {} })
    expect(prompt).toContain('references/value-boundary-classes.md')
    expect(prompt).toContain('promotion_reasons')
  })
})

// Findings 1 & 4 (review round 1): the resolver never stamped dimensions[].priority
// (making P2/P3 sampling unreachable — the 5a gate fails closed by design when the
// stamp is missing), and collapse_supports was folded only into free-text reason
// (5a had no structured field to check a collapse's shared-path/common-oracle basis).
describe('valueEquivalenceBlock — dimension.priority + collapse_supports (Findings 1 & 4)', () => {
  const text = valueEquivalenceBlock().join('\n')

  it('instructs stamping dimensions[].priority using the P0-P3 risk-priority vocabulary', () => {
    expect(text).toMatch(/dimensions\[\]\.priority/)
    expect(text).toMatch(/P0\/P1\/P2\/P3/)
    expect(text).toMatch(/risk-vector/i)
  })

  it('instructs persisting collapse_supports as a structured field, not just free-text reason', () => {
    expect(text).toContain('collapse_supports')
    expect(text).toMatch(/shared-path/)
    expect(text).toMatch(/common-oracle/)
    expect(text).toMatch(/structured/i)
  })

  it('requires a quoted structured mechanism and forbids collapsing independently evidenced routes', () => {
    const prompt = valueEquivalenceBlock().join('\n')
    expect(prompt).toContain('collapse_mechanism')
    expect(prompt).toMatch(/quote/i)
    expect(prompt).toMatch(/separate paths|independently evidenced routes/i)
    expect(prompt).toMatch(/singleton|promot/i)
  })
})

describe('interrogation-taxonomy conditional mode-state bank (Task 3)', () => {
  const taxonomy = readFileSync(join(REF, 'interrogation-taxonomy.md'), 'utf8')

  it('carries all six bank entries with applies_when predicates', () => {
    expect(taxonomy).toMatch(/## Conditional mode-state bank/)
    expect(taxonomy).toContain('applies_when')
    for (const entry of ['outline', 'subtotal-visibility', 'empty-container', 'search-active', 'view-mode-toggle', 'navigate-into-child-and-back']) {
      expect(taxonomy, entry).toContain(entry)
    }
  })
})

// Operator switch: withhold sibling evidence from the resolver without deleting
// the sibling subsystem other features still use. A selected generation runs to
// ~19 page/XMind artifacts the resolver reads in full before writing a single
// dimension; on the BCIN-8194 backtest the operator chose to spend that budget
// elsewhere and treat sibling plans as an offline concern.
describe('siblingPlansDisabled', () => {
  it('is on by default and disabled only by the explicit positive opt-in', () => {
    expect(siblingPlansDisabled({})).toBe(true)
    expect(siblingPlansDisabled({ FQPO_ENABLE_SIBLING_PLANS: '' })).toBe(true)
    expect(siblingPlansDisabled({ FQPO_ENABLE_SIBLING_PLANS: '0' })).toBe(true)
    expect(siblingPlansDisabled({ FQPO_ENABLE_SIBLING_PLANS: '1' })).toBe(false)
    expect(siblingPlansDisabled({ FQPO_ENABLE_SIBLING_PLANS: 'true' })).toBe(false)
    expect(siblingPlansDisabled({ FQPO_NO_SIBLING_PLANS: '1' })).toBe(true)
  })

  it('rejects simultaneous positive and legacy negative switches', () => {
    expect(() => siblingPlansDisabled({ FQPO_ENABLE_SIBLING_PLANS: '1', FQPO_NO_SIBLING_PLANS: '1' }))
      .toThrow(/cannot both be enabled/)
  })
})

describe('siblingPlansBlock when siblings are withheld', () => {
  const manifest = {
    selected: [{ artifact_ids: ['a1', 'a2'] }],
    artifacts: [
      { artifact_id: 'a1', status: 'usable', path: 'output/x/5158043649.page.md' },
      { artifact_id: 'a2', status: 'usable', path: 'output/x/5083892170.page.md' },
    ],
  }
  const args = { featureId: 'BCIN-8194', runDir: '/run', siblingManifest: manifest, repoRoot: '/repo' }

  it('lists every selected artifact when enabled', () => {
    const lines = siblingPlansBlock({ ...args, disabled: false }).join('\n')
    expect(lines).toContain('5158043649.page.md')
    expect(lines).toContain('5083892170.page.md')
  })

  it('names NO artifact path when disabled — that is the whole point', () => {
    const lines = siblingPlansBlock({ ...args, disabled: true }).join('\n')
    expect(lines).not.toContain('5158043649.page.md')
    expect(lines).not.toContain('5083892170.page.md')
    expect(lines).not.toContain('_fetch.json')
  })

  it('says WITHHELD, not "none selected" — the resolver must not go looking', () => {
    const lines = siblingPlansBlock({ ...args, disabled: true }).join('\n')
    expect(lines).toContain('DISABLED')
    expect(lines).toContain('FQPO_ENABLE_SIBLING_PLANS')
    expect(lines).toContain('2 sibling artifact(s) were selected')
    expect(lines).not.toContain('there are no sibling plans selected')
  })

  it('forbids citing a sibling token when disabled', () => {
    const lines = siblingPlansBlock({ ...args, disabled: true }).join('\n')
    expect(lines).toMatch(/do NOT cite a `sibling:` token/i)
  })
})

describe('buildSpineResolverPrompt honours siblingPlansOff', () => {
  const manifest = {
    selected: [{ artifact_ids: ['a1'] }],
    artifacts: [{ artifact_id: 'a1', status: 'usable', path: 'output/x/5158043649.page.md' }],
  }
  const base = {
    featureId: 'BCIN-8194', runDir: '/run', decision: { feature_type: 'parity-port' },
    siblingManifest: manifest, outputPath: '/run/coverage_spine.json',
  }

  it('drops the sibling artifact list from the assembled prompt', () => {
    expect(buildSpineResolverPrompt({ ...base, siblingPlansOff: false })).toContain('5158043649.page.md')
    expect(buildSpineResolverPrompt({ ...base, siblingPlansOff: true })).not.toContain('5158043649.page.md')
  })

  it('keeps the schema contract and taxonomy blocks intact when siblings are off', () => {
    const prompt = buildSpineResolverPrompt({ ...base, siblingPlansOff: true })
    expect(prompt).toContain('Schema contracts the validators enforce mechanically')
    expect(prompt).toContain('execution_route must be one of')
    expect(prompt).toContain('Resolve the coverage spine for BCIN-8194')
  })
})
