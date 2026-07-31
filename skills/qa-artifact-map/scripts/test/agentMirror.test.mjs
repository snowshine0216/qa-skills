// skills/qa-artifact-map/scripts/test/agentMirror.test.mjs
//
// Pattern copied from
// skills/qa-plan-orchestrator/scripts/test/spine/spineResolverAgent.test.mjs —
// the two .agent.md copies (.github/agents for Copilot, .claude/agents for
// Claude Code) must be byte-identical, and the frontmatter's tools/model must
// stay pinned so they cannot silently drift.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repoRoot } from '../../../../test-support/testRoots.mjs'

const GH = join(repoRoot(), '.github', 'agents', 'qa-artifact-map-summarizer.agent.md')
const CL = join(repoRoot(), '.claude', 'agents', 'qa-artifact-map-summarizer.agent.md')

describe('qa-artifact-map-summarizer agent definition', () => {
  it('is mirrored to .claude/agents verbatim (byte-identical)', () => {
    expect(readFileSync(CL, 'utf8')).toBe(readFileSync(GH, 'utf8'))
  })

  it('pins the tools list to Read + Write only (no Bash/Edit)', () => {
    const md = readFileSync(GH, 'utf8')
    expect(md).toMatch(/^tools:\n {2}- Read\n {2}- Write$/m)
    expect(md).not.toMatch(/^\s*-\s*Bash\s*$/m)
    expect(md).not.toMatch(/^\s*-\s*Edit\s*$/m)
  })

  it('declares the narrative JSON output schema fields', () => {
    const md = readFileSync(GH, 'utf8')
    expect(md).toMatch(/input_digest/)
    expect(md).toMatch(/root_cause_by_file/)
    expect(md).toMatch(/cross_run_observations/)
    expect(md).toMatch(/retry_ceiling_flags/)
    expect(md).not.toMatch(/final artifact for the same base name/)
  })

  it('has a name + description frontmatter matching the spawn manifest agentName', () => {
    const md = readFileSync(GH, 'utf8')
    expect(md).toMatch(/^name: qa-artifact-map-summarizer$/m)
    expect(md).toMatch(/^description:/m)
  })

  it('instructs JSON-only output, no markdown fences', () => {
    const md = readFileSync(GH, 'utf8')
    expect(md).toMatch(/JSON only/)
  })
})
