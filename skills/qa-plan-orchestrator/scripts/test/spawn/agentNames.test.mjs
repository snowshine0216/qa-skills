import { describe, expect, it } from 'vitest'
import { readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  PHASE_AGENT_NAMES,
  SOURCE_FAMILY_AGENT_NAMES,
  SUPPORTING_ISSUE_AGENT_NAME,
  UX_PROBE_AGENT_NAME,
  agentNameForPhase,
  agentNameForSourceFamily,
} from '../../lib/spawn/agentNames.mjs'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..')

describe('agentNameForPhase', () => {
  it('names an agent for every single-agent spawn phase', () => {
    // The phases runSpawnPhase dispatches through buildSinglePhaseAgent /
    // buildSinglePhaseReviewAgent. phase1 is excluded: it fans out per source
    // family and is named by agentNameForSourceFamily instead.
    expect(agentNameForPhase('phase3')).toBe('qa-coverage-mapper')
    expect(agentNameForPhase('phase4a')).toBe('qa-subcategory-drafter')
    expect(agentNameForPhase('phase4b')).toBe('qa-topcategory-drafter')
    expect(agentNameForPhase('phase4c')).toBe('qa-compress')
    expect(agentNameForPhase('phase5a')).toBe('qa-reviewer')
    expect(agentNameForPhase('phase5b')).toBe('qa-reviewer')
    expect(agentNameForPhase('phase6')).toBe('qa-quality-refactor')
    expect(agentNameForPhase('phase_clarification')).toBe('qa-clarification-analyzer')
  })

  it('returns null for a phase with no single-agent dispatch', () => {
    expect(agentNameForPhase('phase1')).toBeNull()
    expect(agentNameForPhase('phase0')).toBeNull()
    expect(agentNameForPhase('')).toBeNull()
    expect(agentNameForPhase(undefined)).toBeNull()
  })

  it('does not name the skill itself — qa-plan-orchestrator has no agent definition', () => {
    // spawnPhase4a used to pass 'qa-plan-orchestrator', which is the SKILL name.
    // No .agent.md by that name exists, so every phase-4a shard resolved to an
    // unmeasurable model. Nothing in the map may reintroduce it.
    expect(Object.values(PHASE_AGENT_NAMES)).not.toContain('qa-plan-orchestrator')
    expect(Object.values(SOURCE_FAMILY_AGENT_NAMES)).not.toContain('qa-plan-orchestrator')
  })
})

describe('agentNameForSourceFamily', () => {
  it('names an agent for each of the four phase-1 source families', () => {
    expect(agentNameForSourceFamily('jira')).toBe('qa-evidence-jira')
    expect(agentNameForSourceFamily('confluence')).toBe('qa-evidence-confluence')
    expect(agentNameForSourceFamily('github')).toBe('qa-evidence-github')
    expect(agentNameForSourceFamily('figma')).toBe('qa-evidence-figma')
  })

  it('normalizes case and surrounding whitespace, matching normalizeRequestedSourceFamilies', () => {
    expect(agentNameForSourceFamily('  JIRA ')).toBe('qa-evidence-jira')
  })

  it('returns null for a family it does not know, rather than inventing a name', () => {
    // An unknown family reaching dispatch must fail the identity assertion
    // loudly, not be handed a plausible-looking agent that does not exist.
    expect(agentNameForSourceFamily('slack')).toBeNull()
    expect(agentNameForSourceFamily('')).toBeNull()
  })
})

describe('every name in the map resolves to a real definition', () => {
  // The full both-directories repo gate lives in lib/tests/agentDefinitions.test.mjs.
  // This narrower check keeps the map honest at its own unit-test site, so a typo
  // here fails next to the map rather than only in a repo-wide sweep.
  const declared = new Set(readdirSync(join(REPO_ROOT, '.github', 'agents'))
    .filter((f) => f.endsWith('.agent.md'))
    .map((f) => f.slice(0, -'.agent.md'.length)))

  const named = [
    ...Object.values(PHASE_AGENT_NAMES),
    ...Object.values(SOURCE_FAMILY_AGENT_NAMES),
    SUPPORTING_ISSUE_AGENT_NAME,
    UX_PROBE_AGENT_NAME,
  ].filter(Boolean)

  it('names at least the seven phases plus four families', () => {
    expect(named.length).toBeGreaterThanOrEqual(11)
  })

  it.each(named)('%s.agent.md exists', (name) => {
    expect(declared.has(name)).toBe(true)
  })
})
