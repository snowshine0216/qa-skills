import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
// test/ → scripts/ → qa-plan-orchestrator/
const SKILL_MD_PATH = join(__dirname, '..', '..', '..', 'SKILL.md')

// Sanity-check the path resolution so a restructure doesn't silently test the wrong file.
// Normalize separators so this check works on Windows (backslash) too.
const _normalizedSkillMdPath = SKILL_MD_PATH.replace(/\\/g, '/')
if (!_normalizedSkillMdPath.endsWith('/qa-plan-orchestrator/SKILL.md')) {
  throw new Error(`SKILL_MD_PATH resolved to an unexpected location: ${SKILL_MD_PATH}`)
}

describe('qa-plan-orchestrator SKILL.md – Pre-flight section', () => {
  const content = readFileSync(SKILL_MD_PATH, 'utf8')

  it('contains ## Pre-flight heading', () => {
    expect(content).toMatch(/^## Pre-flight/m)
  })

  it('references playwright-cli as the tier-3 browser method', () => {
    expect(content).toContain('playwright-cli')
  })

  // ADR 0026: the in-app browser is first, then Chrome reuse, then manual login.
  it('documents tier 1 as the authorization-retaining Codex in-app browser', () => {
    expect(content).toContain('integrated in-app')
  })

  it('documents tier 2 (reuse the operator Chrome via the claude-in-chrome MCP)', () => {
    expect(content).toContain('claude-in-chrome')
  })

  it('documents tier 2 as a headed, manual-login browser', () => {
    expect(content).toMatch(/headed/)
    expect(content).toMatch(/log in/i)
  })

  it('documents the FQPO_UX_TIER escape for machines with no extension', () => {
    expect(content).toContain('FQPO_UX_TIER=browser')
  })

  // ADR 0026 §1: the orchestrator attaches no debug port. Pinned as a token check because
  // the retired prerequisite ("relaunch Chrome with a debug port") is the single most
  // likely thing to creep back into operator-facing docs.
  it('never tells the operator to relaunch or attach a debug-port Chrome', () => {
    expect(content).not.toMatch(/9222|remote-debugging/)
  })

  it('does not reference deprecated mcp__computer-use tool', () => {
    expect(content).not.toContain('mcp__computer-use')
  })

  it('documents the phase 0.5 gate as scoped to --figma-url (no link → no gate)', () => {
    expect(content).toContain('--figma-url')
  })

  it('documents the visible halt marker for an unauthenticated session', () => {
    expect(content).toContain('HALT_UX_PREFLIGHT')
  })

  it('documents --allow-provisional-ux as the explicit escape hatch', () => {
    expect(content).toContain('--allow-provisional-ux')
  })

  it('documents the figma-pending provisional marker stamped by the escape hatch', () => {
    expect(content).toContain('figma-pending')
  })

  it('documents the PROVISIONAL banner rendered on the final plan header', () => {
    expect(content).toMatch(/PROVISIONAL/)
  })

  it('does not document the retired silent BROWSER_CAPTURE_UNAVAILABLE-and-continue path', () => {
    expect(content).not.toContain('BROWSER_CAPTURE_UNAVAILABLE')
  })

  it('points to references/ux-evidence-preflight.md for the full marker/flow detail', () => {
    expect(content).toContain('references/ux-evidence-preflight.md')
  })

})

// Fix round 1, Finding 8: exit code 5 + the manual-resume handshake for the G4
// routing gate was undocumented in SKILL.md — mirror how HALT_UX_PREFLIGHT
// (exit 3) is documented above.
// ADR 0025 supersedes ADR 0014's reliability-tier routing: the gate is no
// longer "routing" (there is no inference left to route with) and the parity
// map is no longer a single parity-map.json (it is per-feature shards). This
// block asserts the CURRENT documented contract — the two assertions it used to
// make (a `## Routing gate (G4)` heading, and `parity-map.json` persistence)
// pinned the superseded model and would now hold SKILL.md to a design the code
// no longer implements.
describe('qa-plan-orchestrator SKILL.md – Feature decision gate section (ADR 0025)', () => {
  const content = readFileSync(SKILL_MD_PATH, 'utf8')

  it('contains the ## Feature decision gate heading', () => {
    expect(content).toMatch(/^## Feature decision gate/m)
  })

  it('documents the HALT_ROUTING_UNCONFIRMED marker and its distinct exit code 5', () => {
    expect(content).toContain('HALT_ROUTING_UNCONFIRMED')
    expect(content).toMatch(/exit\s+code\s+\*\*5\*\*|exit 5/)
  })

  it('documents the --feature-type / FQPO_FEATURE_TYPE manual-resume handshake', () => {
    expect(content).toContain('--feature-type')
    expect(content).toContain('FQPO_FEATURE_TYPE')
    expect(content).toContain('--resume')
  })

  it('documents the SHARDED parity-map persistence that makes the ask a one-time cost', () => {
    expect(content).toContain('references/parity-map/<KEY>.json')
    expect(content).toMatch(/once ever|at most once/i)
  })

  it('documents the two-field decision model, not a single feature_type', () => {
    expect(content).toContain('capability_applicability')
    expect(content).toContain('feature_type')
  })

  it('states there is no inference (ADR 0014 T0-T3 tiers are deleted, not merely stricter)', () => {
    expect(content).toMatch(/no inference/i)
  })

  it('does not describe the deleted parity-signal keyword heuristic as live behavior', () => {
    // The section may mention the heuristic to say it is GONE; what it must not
    // do is still gate on it. Pin the removal by requiring the deletion wording
    // wherever the old signal words appear.
    if (/parity-signal/i.test(content)) {
      expect(content).toMatch(/are gone|deleted|superseded|removed/i)
    }
  })

  it('documents the accepted ~100% first-run halt cost of ask-once (ADR 0025 §1)', () => {
    expect(content).toMatch(/first run of every un-mapped feature halts|first-run halt/i)
  })

  it('documents the --refine re-entry self-heal on an already-finalized plan', () => {
    expect(content).toMatch(/already-finalized/)
  })
})
