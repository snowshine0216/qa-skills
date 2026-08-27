import { describe, it, expect } from 'vitest'
import { isOperatorAskHalt } from '../../../../../lib/run-trace/operatorHalt.mjs'
import { analyzeHaltMarkdown, formatAnalyzeHalt } from '../../lib/halt/analyzeHalt.mjs'

describe('formatAnalyzeHalt', () => {
  const halt = formatAnalyzeHalt({
    feature: 'FEAT-SYN',
    runId: '20260826T000000Z-abcd1234',
    errors: ['unknown contract keys: notes'],
  })

  it('packs analysis-unconfirmed with validator failures', () => {
    expect(halt).toContain('HALT_REASON: analysis-unconfirmed')
    expect(halt).toContain('PHASE: analyze')
    expect(halt).toContain('EXPECTED_INPUT: ledger/automation_contract.draft.json')
    expect(halt).toContain('EXPECTED_OUTPUT: validated ledger/automation_contract.json')
    expect(halt).toContain(
      'NEXT_ACTION: bash skills/qa-wdio-author/scripts/run.sh FEAT-SYN --resume --run-id 20260826T000000Z-abcd1234',
    )
    expect(halt).toContain('unknown contract keys: notes')
    expect(halt).not.toMatch(/password/i)
    expect(isOperatorAskHalt(halt)).toBe(true)
  })

  it('wraps the structured halt as operator-ask markdown', () => {
    const markdown = analyzeHaltMarkdown(halt)
    expect(markdown).toContain('# Halt — analyze')
    expect(markdown).toContain(halt)
    expect(markdown).not.toMatch(/password/i)
    expect(isOperatorAskHalt(markdown)).toBe(true)
  })
})
