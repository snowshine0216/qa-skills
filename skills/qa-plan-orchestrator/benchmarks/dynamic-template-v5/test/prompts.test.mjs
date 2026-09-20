import { describe, expect, it } from 'vitest'

const snapshot = {
  sha256: '494820dc299a3c01c3e8eb83c2763b0c89fc02c98fb65b392d1132f45ebe00d0',
  files: [
    { family: 'jira', path: 'context/jira_issue_BCIN-8194.md' },
    { family: 'confluence', path: 'context/confluence_design_BCIN-8194.md' },
    { family: 'github', path: 'context/github_diff_BCIN-8194.md' },
    { family: 'figma', path: 'context/figma_metadata_BCIN-8194.md' },
    { family: 'wiki', path: 'context/wiki_knowledge_BCIN-8194.md' },
    { family: 'xf', path: 'xf_audit.json' },
  ],
}

const loadSubject = async () => import('../lib/prompts.mjs').catch(() => ({
  buildAnalyzePrompt: () => '',
  buildDraftPrompt: () => '',
  buildReviewPrompt: () => '',
  buildRefactorPrompt: () => '',
}))

describe('dynamic-template-v5 prompts', () => {
  it('catches analysis prompts that lose a frozen source path or approved lens', async () => {
    const { buildAnalyzePrompt } = await loadSubject()
    const lensRegistry = [{ id: 'bounded-recovery', title: 'Bounded recovery', canonical_layer: 'Error Handling / Recovery', explanation: 'Exercise controlled faults.' }]
    const prompt = buildAnalyzePrompt({
      snapshot, lensRegistry, outputJsonPath: '/run/coverage_brief.json', outputMarkdownPath: '/run/coverage_brief.md',
    })

    expect(prompt).toContain(snapshot.sha256)
    for (const file of snapshot.files) expect(prompt).toContain(`sources/${file.path}`)
    expect(prompt).toContain('bounded-recovery')
    expect(prompt).toContain('source_families')
    expect(prompt).toContain('lens_dispositions')
    expect(prompt).toContain("status: 'covered' | 'not_applicable'")
    expect(prompt).toContain('/run/coverage_brief.json')
    expect(prompt).toContain('/run/coverage_brief.md')
    expect(prompt).toContain('BCIN-8194')
    expect(prompt).toContain("feature_id: 'BCIN-8194'")
  })

  it('pins identity sentences and the JSON contract to the supplied featureId', async () => {
    const { buildAnalyzePrompt, buildDraftPrompt, buildReviewPrompt, buildRefactorPrompt } = await loadSubject()
    const analyze = buildAnalyzePrompt({
      snapshot, lensRegistry: [{ id: 'bounded-recovery', title: 'Bounded recovery', canonical_layer: 'Error Handling / Recovery', explanation: 'Exercise controlled faults.' }],
      outputJsonPath: '/run/coverage_brief.json', outputMarkdownPath: '/run/coverage_brief.md', featureId: 'BCVE-6124',
    })
    const draft = buildDraftPrompt({
      snapshot, briefPath: '/run/coverage_brief.json', templatePath: '/run/qa-plan-coverage-boilerplate.md',
      templateSha256: 'template-sha-123', outputPath: '/run/qa_plan_final.md', featureId: 'BCVE-6124',
    })
    const review = buildReviewPrompt({
      briefPath: '/run/coverage_brief.json', planPath: '/run/qa_plan_final.md',
      validationPath: '/run/plan_validation.json', outputPath: '/run/review_findings.md', featureId: 'BCVE-6124',
    })
    const refactor = buildRefactorPrompt({
      briefPath: '/run/coverage_brief.json', planPath: '/run/qa_plan_final.md',
      validationPath: '/run/plan_validation.json', reviewPath: '/run/review_findings.md',
      outputPath: '/run/qa_plan_refactored.md', featureId: 'BCVE-6124',
    })

    expect(analyze).toContain('Analyze BCVE-6124')
    expect(analyze).toContain("feature_id: 'BCVE-6124'")
    expect(analyze).not.toContain('Analyze BCIN-8194')
    expect(analyze).not.toContain("feature_id: 'BCIN-8194'")
    expect(draft).toContain('Draft the final BCVE-6124')
    expect(review).toContain('Review the BCVE-6124')
    expect(refactor).toContain('Refactor the BCVE-6124')
    expect(refactor).toMatch(/loop-only/)
  })

  it('does not force unrequested xf/wiki/confluence/figma when requiredFamilies is passed', async () => {
    const { buildAnalyzePrompt } = await loadSubject()
    const prompt = buildAnalyzePrompt({
      snapshot,
      lensRegistry: [{ id: 'bounded-recovery', title: 'Bounded recovery', canonical_layer: 'Error Handling / Recovery', explanation: 'Exercise controlled faults.' }],
      outputJsonPath: '/run/coverage_brief.json',
      outputMarkdownPath: '/run/coverage_brief.md',
      requiredFamilies: ['jira', 'github'],
    })

    expect(prompt).toContain("'jira' | 'github'")
    expect(prompt).not.toContain("'xf'")
    expect(prompt).not.toContain("'wiki'")
    expect(prompt).not.toContain("'confluence'")
    expect(prompt).not.toContain("'figma'")
  })

  it('catches draft prompts that are not bound to brief, template, and both digests', async () => {
    const { buildDraftPrompt } = await loadSubject()
    const prompt = buildDraftPrompt({
      snapshot,
      briefPath: '/run/coverage_brief.json',
      templatePath: '/run/qa-plan-coverage-boilerplate.md',
      templateSha256: 'template-sha-123',
      outputPath: '/run/qa_plan_final.md',
    })

    expect(prompt).toContain(snapshot.sha256)
    expect(prompt).toContain('template-sha-123')
    expect(prompt).toContain('<!-- template_sha256: template-sha-123 -->')
    expect(prompt).toContain('/run/coverage_brief.json')
    expect(prompt).toContain('/run/qa-plan-coverage-boilerplate.md')
    expect(prompt).toContain('/run/qa_plan_final.md')
    expect(prompt).toMatch(/descriptively titled behavioral covering/)
    expect(prompt).toMatch(/claim_key.*trace comment/)
    expect(prompt).toContain('renderTriggerAction')
    expect(prompt).toContain('renderExpected')
    expect(prompt).toContain('When a Clarification covering occupancy table is prepended, copy those action/expected bytes exactly.')
    expect(prompt).toContain('other_payload')
    expect(prompt).toContain('P0/P1 persist')
    expect(prompt).toContain('coverage_spine.json')
    expect(prompt).toContain('unit-coverage suggestions are additional')
    expect(prompt).toMatch(/Iterates/)
    expect(prompt).toMatch(/loop-only/)
    expect(prompt).toMatch(/verbatim in the scenario title or action\/expected/)
    expect(prompt).toContain('SetTemplate')
    expect(prompt).toContain('editInLibraryWeb')
    expect(prompt).toContain('editInMstrWeb')
    expect(prompt).toMatch(/product language/)
  })

  it('points the drafter at coverage_spine.json without inlining it', async () => {
    const { buildAnalyzePrompt, buildDraftPrompt, buildRefactorPrompt } = await loadSubject()
    const draft = buildDraftPrompt({
      snapshot,
      briefPath: '/run/coverage_brief.json',
      templatePath: '/run/qa-plan-coverage-boilerplate.md',
      templateSha256: 'template-sha-123',
      outputPath: '/run/qa_plan_final.md',
      spinePath: '/run/coverage_spine.json',
    })
    expect(draft).toContain('/run/coverage_spine.json')
    expect(draft).toContain('coverage_spine.json')
    expect(draft).toContain('unit-coverage suggestions are additional')
    expect(draft).not.toMatch(/"authoring_surfaces"\s*:/)

    const analyze = buildAnalyzePrompt({
      snapshot,
      lensRegistry: [{ id: 'bounded-recovery', title: 'Bounded recovery', canonical_layer: 'Error Handling / Recovery', explanation: 'Exercise controlled faults.' }],
      outputJsonPath: '/run/coverage_brief.json',
      outputMarkdownPath: '/run/coverage_brief.md',
      spinePath: '/run/coverage_spine.json',
    })
    expect(analyze).toContain('coverage_spine.json')
    expect(analyze).toContain('unit-coverage suggestions are additional')

    const refactor = buildRefactorPrompt({
      briefPath: '/run/coverage_brief.json',
      planPath: '/run/qa_plan_final.md',
      validationPath: '/run/plan_validation.json',
      reviewPath: '/run/review_findings.md',
      outputPath: '/run/qa_plan_refactored.md',
    })
    expect(refactor).toContain('unit-coverage suggestions are additional')
  })

  it('binds conditional review and refactor to deterministic findings without exposing the control', async () => {
    const { buildReviewPrompt, buildRefactorPrompt } = await loadSubject()
    const review = buildReviewPrompt({ briefPath: '/run/coverage_brief.json', planPath: '/run/qa_plan_final.md', validationPath: '/run/plan_validation.json', outputPath: '/run/review_findings.md' })
    const refactor = buildRefactorPrompt({ briefPath: '/run/coverage_brief.json', planPath: '/run/qa_plan_final.md', validationPath: '/run/plan_validation.json', reviewPath: '/run/review_findings.md', outputPath: '/run/qa_plan_refactored.md' })
    for (const prompt of [review, refactor]) {
      expect(prompt).toContain('/run/coverage_brief.json')
      expect(prompt).toContain('/run/qa_plan_final.md')
      expect(prompt).toContain('/run/plan_validation.json')
      expect(prompt).not.toMatch(/control plan|golden plan/i)
    }
    expect(review).toContain('/run/review_findings.md')
    expect(review).toContain('Every deterministic validation gap is blocking')
    expect(review).toContain('Do not dismiss parser-required serialization as a false positive')
    expect(refactor).toContain('/run/review_findings.md')
    expect(refactor).toContain('/run/qa_plan_refactored.md')
    expect(refactor).toContain('clear every deterministic validation gap')
  })

  it('requires executable scenario review even when deterministic gaps are empty', async () => {
    const { buildDraftPrompt, buildReviewPrompt, buildRefactorPrompt } = await loadSubject()
    const draft = buildDraftPrompt({
      snapshot,
      briefPath: '/run/coverage_brief.json',
      templatePath: '/run/qa-plan-coverage-boilerplate.md',
      templateSha256: 'template-sha-123',
      outputPath: '/run/qa_plan_final.md',
    })
    const review = buildReviewPrompt({
      briefPath: '/run/coverage_brief.json',
      planPath: '/run/qa_plan_final.md',
      validationPath: '/run/empty-gap-validation.json',
      outputPath: '/run/review_findings.md',
    })
    const refactor = buildRefactorPrompt({
      briefPath: '/run/coverage_brief.json',
      planPath: '/run/qa_plan_final.md',
      validationPath: '/run/empty-gap-validation.json',
      reviewPath: '/run/review_findings.md',
      outputPath: '/run/qa_plan_refactored.md',
    })

    for (const prompt of [draft, review, refactor]) {
      expect(prompt).toContain('0/4/8/12/16')
      expect(prompt).toMatch(/setup.*object.*role.*state/i)
      expect(prompt).toMatch(/concrete operation/i)
      expect(prompt).toMatch(/observable outcome/i)
    }
    expect(review).toMatch(/every executable scenario/i)
    expect(review).toMatch(/even when.*deterministic.*gaps.*empty/i)
    expect(review).toContain('Exercise the source-backed change on the named product surface with the applicable fixture and supported user.')
    expect(review).toMatch(/BLOCKING_FINDING.*execution gap/i)
  })
})
