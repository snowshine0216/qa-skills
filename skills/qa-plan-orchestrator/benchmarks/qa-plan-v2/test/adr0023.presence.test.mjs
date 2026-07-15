import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// Presence + semantics gate for Task 2: ADR 0023 and the CONTEXT.md glossary must
// encode the three-trial all-pass calibration policy, the live-judge execution
// identity requirement, bundle v3 (calibration semantics only), the full 96-leaf
// raw denominator, deterministic-independent acceptance, diagnostic-first
// branching, and the golden-information firewall. Read-only; no fixtures mutated.

const repoRoot = fileURLToPath(new URL('../../../../../', import.meta.url))
const adrPath = `${repoRoot}docs/adr/0023-three-trial-calibration-and-live-judge-execution-identity.md`
const contextPath = `${repoRoot}CONTEXT.md`

const readText = (p) => readFileSync(p, 'utf8')

describe('ADR 0023 — three-trial calibration + live judge execution identity', () => {
  const adr = readText(adrPath)

  it('has the standard ADR sections: status, context, decision, alternatives, consequences, compatibility, rollback', () => {
    for (const heading of ['status', 'context', 'decision', 'alternative', 'consequence', 'compatibilit', 'rollback']) {
      expect(adr.toLowerCase()).toMatch(new RegExp(`^#{1,3}\\s.*${heading}`, 'im'))
    }
  })

  it('requires three identical calibration trials, all-pass at the 0.90 threshold', () => {
    expect(adr).toMatch(/three[- ]trial/i)
    expect(adr).toMatch(/identical/i)
    expect(adr).toMatch(/\b0\.90\b/)
    expect(adr).toMatch(/all[- ]pass|every trial|all three trials/i)
  })

  it('names the stable calibration and recall request ids', () => {
    expect(adr).toMatch(/trial-1-feature/)
    expect(adr).toMatch(/trial-3-rule3/)
    expect(adr).toMatch(/recall-main/)
  })

  it('requires dispatcher receipts and a canonical resolved execution identity', () => {
    expect(adr).toMatch(/dispatch(er)? receipt/i)
    expect(adr).toMatch(/provider_route/)
    expect(adr).toMatch(/resolved_model_id/)
    expect(adr).toMatch(/inference_settings/)
    expect(adr).toMatch(/execution identity/i)
  })

  it('scopes bundle version 3 to calibration semantics only — not a scoped-recall version', () => {
    expect(adr).toMatch(/bundle[_ ]version.{0,4}3|bundle version 3/i)
    expect(adr).toMatch(/calibration semantics only|not a scoped[- ]recall version/i)
  })

  it('keeps the full 96-leaf raw denominator with no scoped metric', () => {
    expect(adr).toMatch(/\b96\b/)
    expect(adr).toMatch(/no scoped|raw (96-leaf )?denominator|full 96-leaf denominator/i)
  })

  it('keeps deterministic acceptance independent of judge trust (>= 0.70)', () => {
    expect(adr).toMatch(/deterministic/i)
    expect(adr).toMatch(/\b0\.70\b/)
    expect(adr).toMatch(/independent|regardless of (the )?judge|without (the )?judge/i)
  })

  it('requires diagnostic-first branching and names the golden-information firewall', () => {
    expect(adr).toMatch(/diagnos/i)
    expect(adr).toMatch(/before .*coverage|diagnos\w* (first|before)|diagnosis branch/i)
    expect(adr).toMatch(/golden[- ]information firewall|firewall/i)
  })
})

describe('CONTEXT.md glossary — updated for bundle v3 / three-trial trust', () => {
  const context = readText(contextPath)

  it('records bundle version 3 for the three-trial calibration contract', () => {
    expect(context).toMatch(/bundle_version.{0,4}3|bundle version 3/i)
    expect(context).toMatch(/three[- ]trial/i)
  })

  it('names the live recall execution identity match (recall-main)', () => {
    expect(context).toMatch(/recall-main/)
    expect(context).toMatch(/recall_execution_matches|execution identity/i)
  })

  it('does not silently reinterpret v2 bundles as carrying v3 trust semantics', () => {
    // v2 must still be described as a historical/older input, not a v3-trust bundle.
    expect(context).toMatch(/bundle_version.{0,4}2|split recall/i)
    expect(context).toMatch(/historical|older|previous|v2 (bundles?|data)/i)
  })
})
