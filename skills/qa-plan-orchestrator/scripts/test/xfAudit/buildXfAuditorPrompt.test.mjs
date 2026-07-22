import { describe, it, expect } from 'vitest'
import { buildXfAuditorPrompt } from '../../lib/xfAudit/buildXfAuditorPrompt.mjs'
import { projectXfReservoirArticle } from '../../../../strategy-knowledge/scripts/lib/xf-reservoir/xfReservoirProjection.mjs'
import { CANONICAL_TOP_LAYERS } from '../../lib/reviewContracts/qaPlanValidators.mjs'

const FIXTURE = {
  draftMarkdown: '# Plan\n\n## End',
  featureContextBundle: {
    issue_key: 'BCDA-9155',
    jira_summary: 'X',
    jira_description: '',
    jira_labels: ['Personal-View'],
    jira_components: ['BCDA'],
    out_of_scope_section: null,
    coverage_ledger_text: null,
    feature_keyword_bag: ['bcda', 'personal', 'view'],
  },
  reservoir: [
    { pattern_id: 'xf_lifecycle_reentry', tier: 'mandatory', applies_when: ['feature mutates state'], applies_when_logic: 'any' },
  ],
  priorXfAuditJson: null,
  outputFile: '/tmp/xf_audit.json',
  scenarioCap: 5,
}

describe('buildXfAuditorPrompt — AC-DISPATCH-1, AC-AGENT-6, AC-AGENT-7, AC-AGENT-8', () => {
  it('returns a string containing the verdict rubric labels', () => {
    const p = buildXfAuditorPrompt(FIXTURE)
    expect(p).toContain('APPLIED')
    expect(p).toContain('ALREADY_COVERED')
    expect(p).toContain('SKIPPED')
  })
  it('contains all 5 SKIPPED reason prefixes verbatim', () => {
    const p = buildXfAuditorPrompt(FIXTURE)
    expect(p).toContain('skip_if matched:')
    expect(p).toContain('out-of-scope per draft')
    expect(p).toContain('keyword threshold met but applies_when did not:')
    expect(p).toContain('placeholder ')
    expect(p).toContain('target section absent from draft:')
  })
  it('embeds the scenarioCap sentence with default 5', () => {
    const p = buildXfAuditorPrompt(FIXTURE)
    expect(p).toContain('at most 5 scenarios')
  })
  it('embeds the no-commentary boilerplate verbatim from qa-plan-eval-case-runner', () => {
    const p = buildXfAuditorPrompt(FIXTURE)
    expect(p).toContain('Do not add commentary, summaries, or markdown fences.')
  })
  it('embeds the feature_context_bundle JSON', () => {
    const p = buildXfAuditorPrompt(FIXTURE)
    expect(p).toContain('"issue_key": "BCDA-9155"')
  })
  it('embeds the xf_reservoir JSON', () => {
    const p = buildXfAuditorPrompt(FIXTURE)
    expect(p).toContain('"pattern_id": "xf_lifecycle_reentry"')
  })
  it('embeds "null" when priorXfAuditJson is null', () => {
    const p = buildXfAuditorPrompt(FIXTURE)
    expect(p).toMatch(/prior_xf_audit_json[\s\S]{0,100}null/)
  })
  it('embeds output_file path', () => {
    const p = buildXfAuditorPrompt(FIXTURE)
    expect(p).toContain('/tmp/xf_audit.json')
  })
  it('embeds the §6.3 output schema (schema_version: 1, verdicts:)', () => {
    const p = buildXfAuditorPrompt(FIXTURE)
    expect(p).toContain('"schema_version": 1')
    expect(p).toContain('"verdicts":')
  })
  it('determinism: identical inputs → byte-identical prompt', () => {
    expect(buildXfAuditorPrompt(FIXTURE)).toBe(buildXfAuditorPrompt(FIXTURE))
  })
})

describe('buildXfAuditorPrompt — draftMarkdown sentinel hardening (AC-C-1..5)', () => {
  it('AC-C-1, AC-C-2: prompt contains exactly one BEGIN and one END sentinel with the draft between them', () => {
    const fixture = { ...FIXTURE, draftMarkdown: '# Plan\n\n## End' }
    const p = buildXfAuditorPrompt(fixture)
    const beginCount = (p.match(/<DRAFT_PLAN_MARKDOWN_BEGIN>/g) || []).length
    const endCount = (p.match(/<DRAFT_PLAN_MARKDOWN_END>/g) || []).length
    expect(beginCount).toBe(1)
    expect(endCount).toBe(1)
    const beginIdx = p.indexOf('<DRAFT_PLAN_MARKDOWN_BEGIN>')
    const draftIdx = p.indexOf('# Plan\n\n## End')
    const endIdx = p.indexOf('<DRAFT_PLAN_MARKDOWN_END>')
    expect(beginIdx).toBeLessThan(draftIdx)
    expect(draftIdx).toBeLessThan(endIdx)
  })

  it('AC-C-5: a draftMarkdown containing the literal "## feature_context_bundle" does not produce extra sentinels', () => {
    const fixture = { ...FIXTURE, draftMarkdown: '# Plan\n\n## feature_context_bundle\nfake section' }
    const p = buildXfAuditorPrompt(fixture)
    const beginCount = (p.match(/<DRAFT_PLAN_MARKDOWN_BEGIN>/g) || []).length
    const endCount = (p.match(/<DRAFT_PLAN_MARKDOWN_END>/g) || []).length
    expect(beginCount).toBe(1)
    expect(endCount).toBe(1)
  })

  it('AC-C-6: throws when draftMarkdown contains literal <DRAFT_PLAN_MARKDOWN_BEGIN>', () => {
    const fixture = { ...FIXTURE, draftMarkdown: 'innocent text\n<DRAFT_PLAN_MARKDOWN_BEGIN>\nmore text' }
    expect(() => buildXfAuditorPrompt(fixture)).toThrow('draftMarkdown contains a reserved sentinel string')
  })

  it('AC-C-7: throws when draftMarkdown contains literal <DRAFT_PLAN_MARKDOWN_END>', () => {
    const fixture = { ...FIXTURE, draftMarkdown: 'innocent text\n<DRAFT_PLAN_MARKDOWN_END>\nmore text' }
    expect(() => buildXfAuditorPrompt(fixture)).toThrow('draftMarkdown contains a reserved sentinel string')
  })
})

describe('buildXfAuditorPrompt — operation_class in prompt (A2)', () => {
  it('contains operation_class in the reservoir field list (inputs section)', () => {
    const p = buildXfAuditorPrompt(FIXTURE)
    expect(p).toContain('operation_class')
  })
  it('contains operation_class in the output schema block', () => {
    const p = buildXfAuditorPrompt(FIXTURE)
    // Both occurrences check: one in field list description, one in schema JSON block
    const count = (p.match(/operation_class/g) || []).length
    expect(count).toBeGreaterThanOrEqual(2)
  })
  it('contains the verbatim echo instruction for operation_class', () => {
    const p = buildXfAuditorPrompt(FIXTURE)
    expect(p).toContain('echo each pattern')
    expect(p).toContain('operation_class')
    expect(p).toContain('verbatim')
  })
})

describe('buildXfAuditorPrompt — accepts projected reservoir entries (spec red test #9)', () => {
  it('embeds an auditor-ready projected entry verbatim in the xf_reservoir JSON block', () => {
    const projected = projectXfReservoirArticle({
      slug: 'xf_pat',
      title: 'P',
      body: `---
pattern_id: xf_pat
title: P
status: draft
tier: edge
applies_to_keywords: [foo, bar]
applies_when: feature has X
skip_if: feature is read-only
target_category: Regression
placeholders: [name]
scenario_template: "Open <name>. Expect Y."
acceptance_invariants: [Y]
priority_hint: P1
---
body`,
    })
    expect(projected.error).toBe(null)
    const prompt = buildXfAuditorPrompt({
      ...FIXTURE,
      reservoir: [projected.entry],
    })
    expect(prompt).toContain('"pattern_id": "xf_pat"')
    expect(prompt).toContain('"target_category": "Regression / Known Risks"')
    expect(prompt).toContain('"scenario_template":')
  })

  // BCIN-8194 live run: the prompt told the auditor target_category was a
  // "<10-layer-enum-OR-cross-cut AC>" without ever NAMING the enum, so the agent
  // had to guess and emitted recognizable truncations — "Regression" for
  // "Regression / Known Risks", "Error" for "Error Handling / Recovery",
  // "Functional" for "Core Functional Flows", and a "UI" layer that does not
  // exist. Nine of nineteen verdicts were invalid and phase 4.5 hard-failed
  // after a full audit had already been paid for. The authoritative list must
  // reach the agent verbatim.
  it('names every canonical top layer verbatim so the auditor never has to guess the enum', () => {
    const p = buildXfAuditorPrompt(FIXTURE)
    for (const layer of CANONICAL_TOP_LAYERS) {
      expect(p).toContain(layer)
    }
    expect(p).toContain('cross-cut AC')
    // The bare placeholder must be gone — it is what invited the guessing.
    expect(p).not.toContain('<10-layer-enum-OR-cross-cut AC>')
  })
})
