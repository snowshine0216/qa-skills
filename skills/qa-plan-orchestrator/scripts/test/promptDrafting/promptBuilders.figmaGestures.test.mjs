import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { rm } from 'node:fs/promises'
import { buildPhase1Agents } from '../../lib/promptDrafting/phase1RequestBuilders.mjs'

const tempDirs = []

async function makeRunDir() {
  const runDir = await mkdtemp(join(tmpdir(), 'qa-plan-orch-figma-'))
  tempDirs.push(runDir)
  return runDir
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe('figma sub-agent — Trigger Gestures requirement', () => {
  it('embeds the "## Trigger Gestures" section instruction in the figma prompt', async () => {
    const runDir = await makeRunDir()
    const agents = await buildPhase1Agents(
      'BCED-4819',
      runDir,
      { has_supporting_artifacts: false },
      {
        requested_source_families: ['figma'],
        seed_figma_url: 'https://www.figma.com/design/example?node-id=0-1',
      }
    )

    expect(agents).toHaveLength(1)
    const prompt = agents[0].prompt

    expect(prompt).toContain('## Trigger Gestures')
    expect(prompt).toContain('ui_element')
    expect(prompt).toContain('actual_gesture')
    expect(prompt).toContain('misleading_shorthand')
    expect(prompt).toContain('_no trigger gestures captured_')
  })

  it('does not emit a BROWSER_CAPTURE_UNAVAILABLE fallback block — phase 0.5 already gated access, so the agent is told to capture the frames', async () => {
    const runDir = await makeRunDir()
    const agents = await buildPhase1Agents(
      'BCED-4819',
      runDir,
      { has_supporting_artifacts: false },
      {
        requested_source_families: ['figma'],
        seed_figma_url: 'https://www.figma.com/design/example?node-id=0-1',
      }
    )
    expect(agents[0].prompt).not.toContain('BROWSER_CAPTURE_UNAVAILABLE')
    expect(agents[0].prompt).toMatch(/phase 0\.5/i)
  })

  it('non-provisional prompt still asserts the session is already authenticated (regression guard for the provisional branch below)', async () => {
    const runDir = await makeRunDir()
    const agents = await buildPhase1Agents(
      'BCED-4819',
      runDir,
      { has_supporting_artifacts: false },
      {
        requested_source_families: ['figma'],
        seed_figma_url: 'https://www.figma.com/design/example?node-id=0-1',
      }
    )
    expect(agents[0].prompt).toContain('if you reach Phase 1 the session is already authenticated')
  })
})

describe('figma sub-agent — provisional UX evidence (--allow-provisional-ux path)', () => {
  it('states UX evidence is PENDING, forbids browser capture, defers to --refine, and drops the "already authenticated" premise', async () => {
    const runDir = await makeRunDir()
    const agents = await buildPhase1Agents(
      'BCED-4819',
      runDir,
      { has_supporting_artifacts: false },
      {
        requested_source_families: ['figma'],
        seed_figma_url: 'https://www.figma.com/design/example?node-id=0-1',
        provisional: [{ kind: 'figma-pending', created_at: '2026-07-11T00:00:00.000Z' }],
      }
    )

    expect(agents).toHaveLength(1)
    const prompt = agents[0].prompt

    expect(prompt).toMatch(/PENDING/)
    expect(prompt).toMatch(/allow-provisional-ux/)
    expect(prompt).toMatch(/do not attempt browser capture/i)
    expect(prompt).toMatch(/--refine/)
    expect(prompt).not.toContain('already authenticated')
    expect(prompt).not.toContain('BROWSER_CAPTURE_UNAVAILABLE')
  })

  it('does not mutate the non-provisional prompt for a task with an unrelated provisional entry', async () => {
    const runDir = await makeRunDir()
    const agents = await buildPhase1Agents(
      'BCED-4819',
      runDir,
      { has_supporting_artifacts: false },
      {
        requested_source_families: ['figma'],
        seed_figma_url: 'https://www.figma.com/design/example?node-id=0-1',
        provisional: [{ kind: 'some-other-marker', created_at: '2026-07-11T00:00:00.000Z' }],
      }
    )
    expect(agents[0].prompt).toContain('if you reach Phase 1 the session is already authenticated')
  })
})
