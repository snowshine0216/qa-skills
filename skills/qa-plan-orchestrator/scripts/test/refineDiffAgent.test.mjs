import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repoRoot } from '../../../../test-support/testRoots.mjs'

// File-relative so both supported invocations (repository root and
// skills/qa-plan-orchestrator) resolve the same file — drift-remediation plan §3.2.
const GH = join(repoRoot(), '.github', 'agents', 'qa-refine-diff.agent.md')
const CL = join(repoRoot(), '.claude', 'agents', 'qa-refine-diff.agent.md')

describe('qa-refine-diff agent', () => {
  it('emits JSON-validated per-scenario dispositions and forbids sub-spawning', () => {
    const md = readFileSync(GH, 'utf8')
    expect(md).toMatch(/Do NOT spawn or dispatch any subagents/)
    for (const d of ['add', 'merge-into', 'supersede', 'no-change']) expect(md).toContain(d)
    expect(md).toMatch(/qa-plan-comparator/)
  })
  it('is mirrored to .claude/agents verbatim', () => {
    expect(readFileSync(CL, 'utf8')).toBe(readFileSync(GH, 'utf8'))
  })

  // Established run convention (qa-spine-resolver's spineResolverAgent.test.mjs is the worked
  // precedent): pin model + frontmatter tools list so they cannot silently drift.
  it('pins model and the frontmatter tools list so they cannot silently drift', () => {
    const md = readFileSync(GH, 'utf8')
    expect(md).toMatch(/^model: sonnet$/m)
    expect(md).toMatch(/^tools:\n {2}- Read\n {2}- Write$/m)
  })

  // Fix 1 (round 1): the prompt's own named precedent (qa-plan-comparator Rule 2 — "Walk plan B
  // exhaustively. Every bullet/scenario MUST land in exactly one of ...") requires exhaustive
  // disposition coverage. Pin the equivalent mandate here so it cannot silently drop.
  it('mandates exhaustive coverage of every baseline scenario and every new-evidence item (mirrors qa-plan-comparator Rule 2)', () => {
    const md = readFileSync(GH, 'utf8')
    expect(md).toMatch(/EVERY baseline scenario MUST receive[\s\S]*exactly one disposition/)
    expect(md).toMatch(/no-change`[\s\S]*if the evidence does not touch it/)
    expect(md).toMatch(/EVERY[\s\S]*scenario-worthy item in the new evidence MUST be classified/)
    expect(md).toMatch(/an output that[\s\S]*omits any baseline scenario is invalid/i)
  })

  // Fix 2 (round 1): Task 5.4's apply step (applyRefine/editScenarioBlocks) EXACT-matches
  // scenario_title against the baseline markdown to locate the block to remove/edit. Pin the
  // verbatim-title contract so merge-into/supersede dispositions never emit a paraphrased title
  // that silently fails to match.
  it('requires scenario_title to be the verbatim baseline title (incl. <P#> tag) for merge-into/supersede', () => {
    const md = readFileSync(GH, 'utf8')
    expect(md).toMatch(/`scenario_title`[\s\S]*MUST be the VERBATIM title/)
    expect(md).toMatch(/EXACT-matches `scenario_title` against the baseline markdown/)
    expect(md).toMatch(/`target_title`[\s\S]*follows the[\s\S]*same verbatim rule/)
  })

  // Task 5.4b: real qa_plan_final.md drafts use LEADING <P#> tags, not just the trailing
  // form the original wording's lone example (`B <P1>`) implied — pin the position-agnostic
  // wording so it cannot silently regress back to a trailing-only reading.
  it('states the verbatim <P#> tag rule is position-agnostic (leading or trailing)', () => {
    const md = readFileSync(GH, 'utf8')
    expect(md).toMatch(/including its `<P#>` tag[\s\S]*wherever it appears \(leading or trailing\)/)
  })

  // Fix round 1, item 5 (in-run seam): Task 5.4's applyRefine/buildAddBlock now places an
  // `add` scenario under an existing baseline section when its category/subcategory match,
  // or emits a new section otherwise — but only if the disposition actually carries those
  // fields. Pin that the schema/example/rules mandate them, naming both sourcing options.
  it('requires add dispositions to carry category/subcategory naming where the new scenario belongs', () => {
    const md = readFileSync(GH, 'utf8')
    expect(md).toMatch(/`add`[\s\S]*MUST also carry `category`[\s\S]*`subcategory`/)
    expect(md).toMatch(/existing baseline section name/)
    expect(md).toMatch(/drafting-layer canonical top layers/)
    expect(md).toMatch(/"category":/)
    expect(md).toMatch(/"subcategory":/)
  })

  // Task 5.5b: runRefine now re-resolves coverage_spine.json against a refine round's
  // new evidence via the qa-spine-resolver dispatch leg, BEFORE this agent's own
  // dispatch — but only when a prior spine exists to refresh; a spine failure (none to
  // refresh, or a degraded/invalid resolver output) leaves the existing spine in place
  // unchanged. Fix round 1 Finding 3(b) had corrected this same text the OTHER
  // direction (removing an unconditional "re-run" promise the agent never received at
  // the time); this pins the now-accurate, conditional framing so it cannot silently
  // regress to either the old false promise or the now-stale "never re-resolved" claim.
  it('describes the coverage_spine.json input as re-resolved when a prior spine exists, falling back to the existing (possibly stale) one otherwise', () => {
    const md = readFileSync(GH, 'utf8')
    expect(md).toMatch(/re-resolved against this round's evidence/)
    expect(md).toMatch(/EXISTING\s*\(possibly stale\)/)
    expect(md).toMatch(/Task 5\.5b/)
  })
})
