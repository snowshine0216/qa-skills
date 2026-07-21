import { describe, it, expect } from 'vitest'
import { countVerdictDrift } from '../../lib/xfAudit/xfAuditTransformer.mjs'

const cur = { verdicts: [
  { pattern_id: 'xf_a', verdict: 'APPLIED' },
  { pattern_id: 'xf_b', verdict: 'SKIPPED' },
]}
const priorIdent = { verdicts: [
  { pattern_id: 'xf_a', verdict: 'APPLIED' },
  { pattern_id: 'xf_b', verdict: 'SKIPPED' },
]}
const priorOneFlip = { verdicts: [
  { pattern_id: 'xf_a', verdict: 'ALREADY_COVERED' },
  { pattern_id: 'xf_b', verdict: 'SKIPPED' },
]}
const priorTwoFlip = { verdicts: [
  { pattern_id: 'xf_a', verdict: 'ALREADY_COVERED' },
  { pattern_id: 'xf_b', verdict: 'APPLIED' },
]}
const priorLong = { verdicts: [
  { pattern_id: 'xf_a', verdict: 'APPLIED' },
  { pattern_id: 'xf_b', verdict: 'SKIPPED' },
  { pattern_id: 'xf_c', verdict: 'APPLIED' },
]}

describe('countVerdictDrift — AC-DRIFT-1', () => {
  it('prior null → 0', () => { expect(countVerdictDrift(cur, null)).toBe(0) })
  it('identical prior → 0', () => { expect(countVerdictDrift(cur, priorIdent)).toBe(0) })
  it('one flip → 1', () => { expect(countVerdictDrift(cur, priorOneFlip)).toBe(1) })
  it('two flips → 2', () => { expect(countVerdictDrift(cur, priorTwoFlip)).toBe(2) })
  it('length differs → absolute diff', () => { expect(countVerdictDrift(cur, priorLong)).toBe(1) })
})
