import { describe, expect, it } from 'vitest'
import {
  NEVER_REUSED_ARTIFACTS,
  REUSABLE_FAMILIES,
  buildReuseManifest,
  familyArtifactNames,
  isNeverReused,
  reusableArtifactPlan,
} from '../../lib/evidence/evidenceReuseContract.mjs'

const FID = 'BCIN-8194'

describe('REUSABLE_FAMILIES', () => {
  it('carries exactly jira, confluence and figma', () => {
    expect([...REUSABLE_FAMILIES]).toEqual(['jira', 'confluence', 'figma'])
  })

  // github is the one evidence family that MUST stay live: PRs land between runs,
  // and the phase-3 risk gate mints risk vectors from the traceability change ids.
  // A carried-forward copy would silently freeze the risk set to the source run's.
  it('excludes github', () => {
    expect(REUSABLE_FAMILIES).not.toContain('github')
  })
})

describe('familyArtifactNames', () => {
  it('names the jira family artifacts, including the optional supporting pair', () => {
    expect(familyArtifactNames('jira', FID)).toEqual([
      `jira_issue_${FID}.md`,
      `jira_related_issues_${FID}.md`,
      `supporting_issue_summary_${FID}.md`,
      `supporting_issue_relation_map_${FID}.md`,
    ])
  })

  it('names both confluence artifacts — the prose summary AND the contracts table', () => {
    expect(familyArtifactNames('confluence', FID)).toEqual([
      `confluence_design_${FID}.md`,
      `design_contracts_${FID}.md`,
    ])
  })

  it('names the figma capture', () => {
    expect(familyArtifactNames('figma', FID)).toEqual([`figma_metadata_${FID}.md`])
  })

  it('returns nothing for a family that is not reusable', () => {
    expect(familyArtifactNames('github', FID)).toEqual([])
    expect(familyArtifactNames('nonsense', FID)).toEqual([])
  })
})

describe('isNeverReused', () => {
  // Retrieval is what the backtest is measuring. Carrying its OUTPUT forward would
  // mean the cohort re-measures the source run's retrieval, not this run's.
  it.each([
    [`sibling_plans_${FID}`],
    [`wiki_knowledge_${FID}.md`],
    [`github_diff_${FID}.md`],
    [`github_traceability_${FID}.md`],
  ])('refuses to reuse %s', (name) => {
    expect(isNeverReused(name, FID)).toBe(true)
  })

  it.each([
    [`jira_issue_${FID}.md`],
    [`confluence_design_${FID}.md`],
    [`figma_metadata_${FID}.md`],
  ])('permits %s', (name) => {
    expect(isNeverReused(name, FID)).toBe(false)
  })

  it('lists every refusal so the reason is inspectable, not implicit', () => {
    expect(NEVER_REUSED_ARTIFACTS.length).toBeGreaterThan(0)
    for (const row of NEVER_REUSED_ARTIFACTS) {
      expect(row.reason).toBeTruthy()
    }
  })
})

describe('reusableArtifactPlan', () => {
  const present = (...names) => new Set(names)

  it('plans the context artifacts and the phase-1 output for each satisfied family', () => {
    const plan = reusableArtifactPlan({
      featureId: FID,
      families: ['jira'],
      sourceContextNames: present(`jira_issue_${FID}.md`, `jira_related_issues_${FID}.md`),
      sourceRootNames: present('phase1_jira_output.md'),
    })
    expect(plan.families).toEqual([
      expect.objectContaining({ family: 'jira', satisfied: true }),
    ])
    expect(plan.contextFiles).toEqual([`jira_issue_${FID}.md`, `jira_related_issues_${FID}.md`])
    expect(plan.rootFiles).toEqual(['phase1_jira_output.md'])
  })

  it('treats a family whose REQUIRED artifacts are missing as unsatisfied and copies nothing for it', () => {
    const plan = reusableArtifactPlan({
      featureId: FID,
      families: ['confluence'],
      sourceContextNames: present(`confluence_design_${FID}.md`), // design_contracts missing
      sourceRootNames: present('phase1_confluence_output.md'),
    })
    expect(plan.families[0]).toMatchObject({ family: 'confluence', satisfied: false })
    expect(plan.contextFiles).toEqual([])
    expect(plan.rootFiles).toEqual([])
  })

  it('names WHY a family was not satisfied, so a skipped reuse is never silent', () => {
    const plan = reusableArtifactPlan({
      featureId: FID,
      families: ['figma'],
      sourceContextNames: present(),
      sourceRootNames: present(),
    })
    expect(plan.families[0].missing).toContain(`figma_metadata_${FID}.md`)
  })

  it('does not require the OPTIONAL jira supporting artifacts', () => {
    const plan = reusableArtifactPlan({
      featureId: FID,
      families: ['jira'],
      sourceContextNames: present(`jira_issue_${FID}.md`, `jira_related_issues_${FID}.md`),
      sourceRootNames: present('phase1_jira_output.md'),
    })
    expect(plan.families[0].satisfied).toBe(true)
  })

  it('copies the optional supporting artifacts when the source run has them', () => {
    const plan = reusableArtifactPlan({
      featureId: FID,
      families: ['jira'],
      sourceContextNames: present(
        `jira_issue_${FID}.md`, `jira_related_issues_${FID}.md`, `supporting_issue_summary_${FID}.md`,
      ),
      sourceRootNames: present('phase1_jira_output.md'),
    })
    expect(plan.contextFiles).toContain(`supporting_issue_summary_${FID}.md`)
  })

  it('refuses a family outside the reusable set even when asked for it explicitly', () => {
    const plan = reusableArtifactPlan({
      featureId: FID,
      families: ['github'],
      sourceContextNames: present(`github_diff_${FID}.md`, `github_traceability_${FID}.md`),
      sourceRootNames: present('phase1_github_output.md'),
    })
    expect(plan.contextFiles).toEqual([])
    expect(plan.families[0]).toMatchObject({ family: 'github', satisfied: false, reusable: false })
  })

  it('is empty for an empty family list', () => {
    const plan = reusableArtifactPlan({
      featureId: FID, families: [], sourceContextNames: new Set(), sourceRootNames: new Set(),
    })
    expect(plan).toEqual({ families: [], contextFiles: [], rootFiles: [] })
  })
})

describe('buildReuseManifest', () => {
  it('records the source run, the satisfied families, and every copied file', () => {
    const manifest = buildReuseManifest({
      sourceRunId: '20260727T111947Z-b9510658',
      plan: {
        families: [
          { family: 'jira', satisfied: true, reusable: true, missing: [] },
          { family: 'figma', satisfied: false, reusable: true, missing: ['figma_metadata_X.md'] },
        ],
        contextFiles: ['jira_issue_X.md'],
        rootFiles: ['phase1_jira_output.md'],
      },
    })
    expect(manifest.source_run_id).toBe('20260727T111947Z-b9510658')
    expect(manifest.families_reused).toEqual(['jira'])
    expect(manifest.families_refetched).toEqual(['figma'])
    expect(manifest.files).toEqual(['context/jira_issue_X.md', 'phase1_jira_output.md'])
  })

  // A backtest row that reused evidence has fewer dispatches than one that did not.
  // Comparing them without this marker compares two different experiments.
  it('is null-free and JSON-serializable so it can be stamped into run.json', () => {
    const manifest = buildReuseManifest({
      sourceRunId: 'r1',
      plan: { families: [], contextFiles: [], rootFiles: [] },
    })
    expect(JSON.parse(JSON.stringify(manifest))).toEqual(manifest)
    expect(manifest.families_reused).toEqual([])
  })
})
