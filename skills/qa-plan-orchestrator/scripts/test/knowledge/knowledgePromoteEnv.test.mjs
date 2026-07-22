import { describe, it, expect } from 'vitest'
import { isKnowledgePromoteEnabled } from '../../lib/knowledge/knowledgePromoteEnv.mjs'

describe('isKnowledgePromoteEnabled', () => {
  it('defaults ON when unset or empty', () => {
    expect(isKnowledgePromoteEnabled({})).toBe(true)
    expect(isKnowledgePromoteEnabled({ STRATEGY_KNOWLEDGE_AUTO_PROMOTE: '' })).toBe(true)
    expect(isKnowledgePromoteEnabled()).toBe(true)
  })
  it('is OFF for falsy strings (case/space-insensitive)', () => {
    for (const v of ['false', '0', 'off', 'no', ' FALSE ', 'Off']) {
      expect(isKnowledgePromoteEnabled({ STRATEGY_KNOWLEDGE_AUTO_PROMOTE: v })).toBe(false)
    }
  })
  it('stays ON for any other value', () => {
    expect(isKnowledgePromoteEnabled({ STRATEGY_KNOWLEDGE_AUTO_PROMOTE: 'true' })).toBe(true)
    expect(isKnowledgePromoteEnabled({ STRATEGY_KNOWLEDGE_AUTO_PROMOTE: '1' })).toBe(true)
  })
})
