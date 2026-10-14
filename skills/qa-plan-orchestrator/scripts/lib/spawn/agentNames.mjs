// Pure: which `.agent.md` definition serves each dispatch this skill makes.
//
// Before this map existed, most of the pipeline dispatched anonymously. The
// 2026-07-28 BCIN-8194 pilot's trace showed it plainly: every phase-1 family,
// phase 3, phase 4a, phase 4b and phase 6 recorded `agent_name: null`, so the
// registry had no definition to read a model from and every one of those calls
// landed on the dashboard as an unmeasurable cost. Phase 4a was worse than
// silent — it passed 'qa-plan-orchestrator', which is the SKILL's name and has
// no definition anywhere, so it resolved `unresolved` rather than merely unnamed.
//
// The names below are also load-bearing for the model tier a call actually runs
// at: per CLAUDE.md a definition's `model:` is honored ONLY when the agent is
// invoked by `agentName`. An anonymous dispatch does not just lose the label,
// it loses the pin.
//
// Nothing here reads the disk. assertAgentIdentity.mjs checks that each of these
// names resolves to a real, mirrored, alias-pinned definition before dispatch.

/** Single-agent spawn phases. Phase 1 fans out per family — see below. */
export const PHASE_AGENT_NAMES = Object.freeze({
  phase3: 'qa-coverage-mapper',
  phase4a: 'qa-subcategory-drafter',
  phase4c: 'qa-compress',
  phase4b: 'qa-topcategory-drafter',
  phase5a: 'qa-reviewer',
  phase5b: 'qa-reviewer',
  phase6: 'qa-quality-refactor',
  phase_clarification: 'qa-clarification-analyzer',
  phase_v5_analyze: 'qa-coverage-mapper',
  phase_v5_outline: 'qa-coverage-mapper',
  phase_v5_draft: 'testing-plan-generator',
  phase_v5_review: 'qa-reviewer',
  phase_v5_refactor: 'qa-quality-refactor',
})

/** The four phase-1 evidence families. */
export const SOURCE_FAMILY_AGENT_NAMES = Object.freeze({
  jira: 'qa-evidence-jira',
  confluence: 'qa-evidence-confluence',
  github: 'qa-evidence-github',
  figma: 'qa-evidence-figma',
})

// A supporting issue is read through the same jira route, under the same
// context-only policy, so it is the same agent rather than a near-duplicate one.
export const SUPPORTING_ISSUE_AGENT_NAME = 'qa-evidence-jira'

// The phase-0.5 UX access probe and the --refine figma recapture both drive the
// access tiers in references/ux-evidence-preflight.md, which is precisely the
// figma evidence agent's route.
export const UX_PROBE_AGENT_NAME = 'qa-evidence-figma'

/** The agent for a single-agent phase, or null when the phase has none. */
export function agentNameForPhase(phaseId) {
  return PHASE_AGENT_NAMES[String(phaseId ?? '').trim()] ?? null
}

/**
 * The agent for a phase-1 source family, or null for a family this skill has no
 * evidence agent for.
 *
 * Normalized the same way normalizeRequestedSourceFamilies normalizes the
 * request, so a family that survives that filter looks the same to both. Null
 * rather than a fallback: an unknown family reaching dispatch must fail the
 * identity assertion loudly, because it also has no artifact paths and no
 * approved route, and a plausible-looking agent name would hide all three.
 */
export function agentNameForSourceFamily(sourceFamily) {
  return SOURCE_FAMILY_AGENT_NAMES[String(sourceFamily ?? '').trim().toLowerCase()] ?? null
}
