import { join } from 'node:path'

// Pure: the phase-keyed 'Required references' block prepended to a subagent's task text.
// Batch-5: split out of promptBuilders.mjs -- used by phase1 request building, deep-research
// spawn requests, and the generic per-phase task builder, so it moved to its own leaf rather
// than living inside any one of those.
export function getPhaseReferenceInstructions(phaseId, skillRoot) {
  const ref = (p) => join(skillRoot, p)
  const blocks = {
    phase1: `Required references (read before starting):
- ${ref('SKILL.md')} — runtime setup and artifact contract
- ${ref('references/context-coverage-contract.md')} — use approved skills: jira→jira-cli, confluence→confluence, github→github, figma→browser/snapshots. Do not use web fetch for Jira/Confluence/GitHub.`,
    phase3: `Required references (read before starting):
- ${ref('references/phase3-contract.md')} — coverage-ledger required sections, scenario-units row format, and orphan-candidate rule
- ${ref('references/context-coverage-contract.md')} — mandatory coverage candidate rules, silent-drop prohibition
- ${ref('references/context-index-schema.md')} — artifact lookup structure and columns`,
    phase4a: `Required references (read before starting):
- ${ref('references/phase4a-contract.md')} — subcategory-only draft contract, embedded scaffold, and few-shot rules`,
    phase4b: `Required references (read before starting):
- ${ref('references/phase4b-contract.md')} — canonical top-layer taxonomy, bounded research rule, Phase 6 few-shot ownership, and final scaffold`,
    phase5a: `Required references (read before starting):
- ${ref('references/review-rubric-phase5a.md')} — context-artifact audit, section review checklist, bounded research rule, and pass/return rules`,
    phase5b: `Required references (read before starting):
- ${ref('references/review-rubric-phase5b.md')} — shipment-readiness checkpoints, bounded research rule, and pass/return rules derived from references/checkpoints.md`,
    phase6: `Required references (read before starting):
- ${ref('references/review-rubric-phase6.md')} — final layering, few-shot cleanup, and promotion-readiness checks
- ${ref('references/e2e-coverage-rules.md')} — mandatory E2E journey, minimum journey types`,
  }
  return blocks[phaseId] || ''
}
