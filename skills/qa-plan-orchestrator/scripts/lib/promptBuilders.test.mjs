import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  buildPhase1Agents,
  buildSinglePhaseAgent,
  buildSinglePhaseReviewAgent,
  buildUxAccessProbePrompt,
  UX_MARKER_SNIPPET,
  USAGE_REPORTING_INSTRUCTION,
} from './promptDrafting/promptBuilders.mjs'

const tempDirs = []

async function makeRunDir() {
  const runDir = await mkdtemp(join(tmpdir(), 'qa-plan-orch-'))
  tempDirs.push(runDir)
  return runDir
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map(async (dir) => {
    await import('node:fs/promises').then(({ rm }) => rm(dir, { recursive: true, force: true }))
  }))
})

describe('promptBuilders prompt extraction', () => {
  it('buildPhase1Agents returns non-empty prompts from normalized request payload', async () => {
    const runDir = await makeRunDir()
    const agents = await buildPhase1Agents(
      'BCIN-2681',
      runDir,
      { has_supporting_artifacts: false },
      { requested_source_families: ['jira', 'confluence'] }
    )

    expect(agents).toHaveLength(2)
    expect(agents[0].prompt).toBeTypeOf('string')
    expect(agents[0].prompt.length).toBeGreaterThan(0)
    expect(agents[1].prompt).toBeTypeOf('string')
    expect(agents[1].prompt.length).toBeGreaterThan(0)
  })

  it('buildSinglePhaseAgent returns non-empty prompt for phase3', async () => {
    const runDir = await makeRunDir()
    await mkdir(join(runDir, 'context'), { recursive: true })
    await writeFile(join(runDir, 'task.json'), JSON.stringify({ latest_draft_path: null }, null, 2))
    await writeFile(join(runDir, 'context', 'artifact_lookup_BCIN-2681.md'), '# artifact lookup\n')

    const agent = await buildSinglePhaseAgent('phase3', 'BCIN-2681', runDir, {})
    expect(agent.prompt).toBeTypeOf('string')
    expect(agent.prompt.length).toBeGreaterThan(0)
  })
})

describe('usage reporting instruction is appended to every phase prompt', () => {
  const featureId = 'BCIN-999'

  async function seedMinimalContext(runDir) {
    await mkdir(join(runDir, 'context'), { recursive: true })
    await mkdir(join(runDir, 'drafts'), { recursive: true })
    await writeFile(join(runDir, 'task.json'), JSON.stringify({ latest_draft_path: null }, null, 2))
    await writeFile(join(runDir, 'context', `artifact_lookup_${featureId}.md`), '# artifact lookup\n')
    await writeFile(join(runDir, 'context', `review_notes_${featureId}.md`), '# review notes\n')
    await writeFile(join(runDir, 'context', `review_delta_${featureId}.md`), '# review delta\n')
    await writeFile(join(runDir, 'context', `checkpoint_audit_${featureId}.md`), '# checkpoint audit\n')
    await writeFile(join(runDir, 'context', `checkpoint_delta_${featureId}.md`), '# checkpoint delta\n')
    await writeFile(join(runDir, 'drafts', 'qa_plan_phase4a_r1.md'), '# phase4a draft\n')
    await writeFile(join(runDir, 'drafts', 'qa_plan_phase4b_r1.md'), '# phase4b draft\n')
    await writeFile(join(runDir, 'drafts', 'qa_plan_phase5a_r1.md'), '# phase5a draft\n')
    await writeFile(join(runDir, 'drafts', 'qa_plan_phase5b_r1.md'), '# phase5b draft\n')
  }

  it('instruction block references ## Usage with input_tokens/output_tokens', () => {
    expect(USAGE_REPORTING_INSTRUCTION).toMatch(/## Usage/)
    expect(USAGE_REPORTING_INSTRUCTION).toMatch(/input_tokens/)
    expect(USAGE_REPORTING_INSTRUCTION).toMatch(/output_tokens/)
  })

  it.each(['jira', 'confluence', 'github', 'figma'])(
    'phase1 %s agent prompt ends with the instruction',
    async (family) => {
      const runDir = await makeRunDir()
      const agents = await buildPhase1Agents(
        featureId,
        runDir,
        { has_supporting_artifacts: false },
        { requested_source_families: [family] },
      )
      expect(agents[0].prompt).toContain(USAGE_REPORTING_INSTRUCTION)
    },
  )

  it.each(['phase3', 'phase4a', 'phase4b', 'phase6'])(
    '%s single-phase agent prompt contains the instruction',
    async (phaseId) => {
      const runDir = await makeRunDir()
      await seedMinimalContext(runDir)
      const agent = await buildSinglePhaseAgent(phaseId, featureId, runDir, {})
      expect(agent.prompt).toContain(USAGE_REPORTING_INSTRUCTION)
    },
  )

  it.each(['phase5a', 'phase5b'])(
    '%s review agent prompt contains the instruction',
    async (phaseId) => {
      const runDir = await makeRunDir()
      await seedMinimalContext(runDir)
      const agent = await buildSinglePhaseReviewAgent(phaseId, featureId, runDir, {})
      expect(agent.prompt).toContain(USAGE_REPORTING_INSTRUCTION)
    },
  )
})

// ADR 0026 replaced this block's original contract ("CDP attach only, no anonymous open
// fallback"). Opening a browser is no longer forbidden — it IS tier 2 — so what is pinned
// now is the rule that actually mattered: an unauthenticated page is never evidence.
describe('phase1 figma agent: agent-driven access, unauthenticated page is never evidence', () => {
  const figmaTask = {
    requested_source_families: ['figma'],
    seed_figma_url: 'https://www.figma.com/design/abc/Spec',
  }

  async function getFigmaPrompt() {
    const runDir = await makeRunDir()
    const agents = await buildPhase1Agents(
      'BCIN-123',
      runDir,
      { has_supporting_artifacts: false },
      figmaTask,
    )
    return agents[0].prompt
  }

  it('points to the ux-evidence-preflight reference for the capture flow rather than duplicating commands inline', async () => {
    const prompt = await getFigmaPrompt()
    expect(prompt).toMatch(/ux-evidence-preflight\.md/)
  })

  it('forbids capturing an unauthenticated/login-walled page as evidence', async () => {
    const prompt = await getFigmaPrompt()
    expect(prompt).toMatch(/unauthenticated|login wall|logged in/i)
  })

  it('never instructs the agent to attach or relaunch a debug-port Chrome (ADR 0026 §1)', async () => {
    const prompt = await getFigmaPrompt()
    expect(prompt).not.toMatch(/9222|remote-debugging|attach\s+--cdp/)
  })

  it('states phase 0.5 already gates Figma access and does not instruct a capture-unavailable placeholder', async () => {
    const prompt = await getFigmaPrompt()
    expect(prompt).toMatch(/phase 0\.5/i)
    expect(prompt).not.toContain('BROWSER_CAPTURE_UNAVAILABLE')
  })

  it('surfaces seed_figma_url so the agent knows which URL to navigate to', async () => {
    const prompt = await getFigmaPrompt()
    expect(prompt).toContain('https://www.figma.com/design/abc/Spec')
  })
})

describe('buildUxAccessProbePrompt (ADR 0026)', () => {
  const base = { figmaUrl: 'https://www.figma.com/design/abc/Spec', outputPath: '/run/ux_access_probe_BCIN-1.json', profileDir: '/home/u/.qa-skills/ux-browser-profile' }

  it('tier 1 reuses the operator Chrome via the MCP, capped at one call (the 300s-block mitigation)', () => {
    const p = buildUxAccessProbePrompt(base)
    expect(p).toContain('list_connected_browsers')
    expect(p).toMatch(/AT MOST ONCE/)
  })

  it('tier 2 opens a HEADED browser on the persistent profile so a manual login survives --resume', () => {
    const p = buildUxAccessProbePrompt(base)
    expect(p).toContain('--headed')
    expect(p).toContain('--persistent')
    expect(p).toContain("--profile='/home/u/.qa-skills/ux-browser-profile'")
  })

  it('FQPO_UX_TIER=browser disables tier 1 outright', () => {
    const p = buildUxAccessProbePrompt({ ...base, tier: 'browser' })
    expect(p).toMatch(/Tier 1 .* is DISABLED/)
    expect(p).not.toContain('list_connected_browsers')
  })

  it('attaches no debug port in either tier', () => {
    expect(buildUxAccessProbePrompt(base)).not.toMatch(/9222|remote-debugging|--cdp/)
  })

  it('tells the agent to report a login wall as a reached page, not a failure', () => {
    const p = buildUxAccessProbePrompt(base)
    expect(p).toMatch(/A login wall IS a reached page/)
    expect(p).toMatch(/do not try to log in/i)
  })

  it('names the output path and forbids fabricating markers', () => {
    const p = buildUxAccessProbePrompt(base)
    expect(p).toContain(base.outputPath)
    expect(p).toMatch(/[Nn]ever invent/)
  })

  // The orchestrator loop writes a subagent's RESPONSE over its output_file (SKILL.md,
  // "Resume / re-emit handshake"). A prompt that asked for a path or prose would therefore
  // destroy the artifact it just wrote, and the gate would report "never reached" for a
  // session that was in fact authenticated — the happy path would never pass in production.
  it('requires the JSON as the RESPONSE as well as the file, so the response cannot clobber it', () => {
    const p = buildUxAccessProbePrompt(base)
    expect(p).toMatch(/make it your entire final response/i)
    expect(p).toMatch(/writes your response over/i)
    expect(p).not.toMatch(/return its path/i)
  })

  // evaluateAuthMarkers ORs three markers; body text is the backstop for a wall that neither
  // bounces the path nor renders an email input. Truncating it would let such a wall score
  // as authenticated — a plan built from a login wall.
  it('sends bodyText whole — no truncation of the third auth marker', () => {
    expect(UX_MARKER_SNIPPET).not.toMatch(/slice\(/)
    expect(buildUxAccessProbePrompt(base)).toMatch(/verbatim.*do not shorten|do not shorten or summarize/i)
  })
})
