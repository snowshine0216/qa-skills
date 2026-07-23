import { describe, it, expect } from 'vitest'
import {
  screenshotBlock,
  findingsCaptureBlock,
  staleCorrectionBlock,
  execBriefingBlock,
} from '../../lib/scenario-execution/unitPromptBlocks.mjs'

describe('screenshotBlock', () => {
  it('includes QA_BROWSER_SCREENSHOT_DIR', () => {
    expect(screenshotBlock()).toContain('$QA_BROWSER_SCREENSHOT_DIR')
  })

  it('instructs cd into screenshot dir as first bash call', () => {
    expect(screenshotBlock()).toContain('cd "$QA_BROWSER_SCREENSHOT_DIR"')
  })

  it('shows numbered screenshot filename examples', () => {
    expect(screenshotBlock()).toContain('001-')
  })
})

// Task 2 (checklist 3, A8) — findings/stale-correction blocks route their `cat >`
// target through the caller-supplied per-attempt scratch dir instead of the shared
// `/tmp`, which collides across concurrently-dispatched units.
describe('findingsCaptureBlock — scratch-dir routing (Task 2, A8)', () => {
  const base = { scenarioId: 'scenario-01', generation: 1, strategyTestRunDir: '/runs/st' }

  it('without scratchDir: keeps the legacy /tmp/finding.json path byte-stable', () => {
    const block = findingsCaptureBlock(base)
    expect(block).toContain("cat > /tmp/finding.json <<'JSON'")
    expect(block).toContain('--from-file /tmp/finding.json --json')
  })

  it('with scratchDir: writes to <scratchDir>/finding.json and never mentions /tmp', () => {
    const block = findingsCaptureBlock({ ...base, scratchDir: '/x/scratch' })
    expect(block).toContain("cat > /x/scratch/finding.json <<'JSON'")
    expect(block).toContain('--from-file /x/scratch/finding.json --json')
    expect(block).not.toContain('/tmp/finding.json')
    expect(block).not.toContain('/tmp')
  })
})

describe('staleCorrectionBlock — scratch-dir routing (Task 2, A8)', () => {
  const base = { scenarioId: 'scenario-01', generation: 1, strategyTestRunDir: '/runs/st' }

  it('without scratchDir: keeps the legacy /tmp/finding.json path byte-stable', () => {
    const block = staleCorrectionBlock(base)
    expect(block).toContain("cat > /tmp/finding.json <<'JSON'")
    expect(block).toContain('--from-file /tmp/finding.json --json')
  })

  it('with scratchDir: writes to <scratchDir>/finding.json and never mentions /tmp', () => {
    const block = staleCorrectionBlock({ ...base, scratchDir: '/x/scratch' })
    expect(block).toContain("cat > /x/scratch/finding.json <<'JSON'")
    expect(block).not.toContain('/tmp/finding.json')
    expect(block).not.toContain('/tmp')
  })
})

// Pure splice used by buildScenarioPrompt to inject the loaded exec_briefing.md content —
// the caller (buildScenarioPrompt) owns loading the template text, this function only
// substitutes the placeholder, keeping every block builder in this module pure/I/O-free.
describe('execBriefingBlock — {{SCRATCH_DIR}} placeholder splice (Task 2, A8)', () => {
  it('replaces every {{SCRATCH_DIR}} occurrence with the literal path', () => {
    const template = 'Scratch is `{{SCRATCH_DIR}}`. Write inside `{{SCRATCH_DIR}}` only.'
    const out = execBriefingBlock(template, '/runs/r/scenarios/s1/attempts/1/scratch')
    expect(out).toBe('Scratch is `/runs/r/scenarios/s1/attempts/1/scratch`. Write inside `/runs/r/scenarios/s1/attempts/1/scratch` only.')
    expect(out).not.toContain('{{SCRATCH_DIR}}')
  })

  it('leaves template text with no placeholder untouched', () => {
    expect(execBriefingBlock('no placeholder here', '/x')).toBe('no placeholder here')
  })
})
