import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { rm } from 'node:fs/promises'
import { buildPhase1Agents } from '../lib/promptBuilders.mjs'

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

  it('still emits BROWSER_CAPTURE_UNAVAILABLE fallback wording', async () => {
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
    expect(agents[0].prompt).toContain('BROWSER_CAPTURE_UNAVAILABLE')
  })
})
