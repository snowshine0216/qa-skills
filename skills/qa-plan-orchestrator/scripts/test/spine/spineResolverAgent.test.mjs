import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repoRoot } from '../../../../../test-support/testRoots.mjs'

// File-relative so both supported invocations (repository root and
// skills/qa-plan-orchestrator) resolve the same file — drift-remediation plan §3.2.
const GH = join(repoRoot(), '.github', 'agents', 'qa-spine-resolver.agent.md')
const CL = join(repoRoot(), '.claude', 'agents', 'qa-spine-resolver.agent.md')

describe('qa-spine-resolver agent definition', () => {
  it('carries the anti-delegation line, the search try-order, and selects (never invents) coordinates', () => {
    const md = readFileSync(GH, 'utf8')
    expect(md).toMatch(/Do NOT spawn or dispatch any subagents/)
    expect(md).toMatch(/skills\/confluence/)
    expect(md).toMatch(/tavily-search/)
    expect(md).toMatch(/direct HTTP/)
    expect(md).toMatch(/surface-coordinates\.md/)
    expect(md).toMatch(/degraded-optional|unconfirmed/)
  })
  it('is mirrored to .claude/agents verbatim', () => {
    expect(readFileSync(CL, 'utf8')).toBe(readFileSync(GH, 'utf8'))
  })

  // Task 4.4 review finding: Sources §1 described inline `dimensions[].status:
  // "unconfirmed"` as the mechanism for unreachable-source rows, while the Rules
  // section + the phase-6 validator (spineCoverageValidator.mjs SPINE_DISPOSITION_KEYS
  // / unjustifiedDispositionFailures) read ONLY the top-level `unconfirmed[]` array of
  // {id, reason}. An agent following the old Sources §1 sentence literally produced
  // spine JSON the validator rejected. This locks the prompt to the single mechanism
  // the validator actually reads.
  it('requires the top-level unconfirmed[] array (not inline status alone) for unreachable/unresolved rows', () => {
    const md = readFileSync(GH, 'utf8')
    // REQUIRED mechanism: a top-level unconfirmed[] entry shaped {id, reason}
    expect(md).toMatch(/REQUIRED mechanism is a top-level `unconfirmed\[\]` entry/)
    expect(md).toMatch(/"id":\s*"<row id>",\s*"reason":/)
    // row-id shape pinned to what spineCoverageValidator.mjs / coverageSpine.mjs
    // actually key off: `${dimensionId}:${value}` for a dimension value row,
    // `${interactionId}` (verbatim) for an interaction row
    expect(md).toMatch(/\$\{dimensionId\}:\$\{value\}/)
    expect(md).toMatch(/\$\{interactionId\}/)
    // reason must be required non-empty, stated in both Sources §1 and Rules
    expect((md.match(/`reason` non-empty/g) || []).length).toBeGreaterThanOrEqual(2)
    // inline status is explicitly demoted: allowed in lockstep, never a substitute
    expect(md).toMatch(/NEVER a substitute for the top-level `unconfirmed\[\]` entry/)
    expect(md).toMatch(/an inline `dimensions\[\]\.status` alone never satisfies this/)
    // must NOT still instruct the old bare-inline-status-as-sole-mechanism wording
    expect(md).not.toMatch(/emit the affected rows `status: "unconfirmed"`/)
  })

  it('pins model and the frontmatter tools list so they cannot silently drift', () => {
    const md = readFileSync(GH, 'utf8')
    expect(md).toMatch(/^model: sonnet$/m)
    expect(md).toMatch(/^tools:\n {2}- Read\n {2}- Bash\n {2}- Write$/m)
  })
})
