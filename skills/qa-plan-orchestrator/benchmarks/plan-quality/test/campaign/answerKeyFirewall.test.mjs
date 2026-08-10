import { describe, expect, it } from 'vitest'
import { createAnswerKeyFirewall } from '../../lib/campaign/answerKeyFirewall.mjs'

const identity = Object.freeze({ case_id: 'BCVE-6124', lane: 'cutoff_clean', trial: 1, attempt: 2 })

describe('answer-key firewall', () => {
  it('fails closed when a caller claims terminal before the durable receipt proves Phase 7 and the knowledge hook', async () => {
    const firewall = createAnswerKeyFirewall({
      exists: async () => true,
      lstat: async () => ({ isSymbolicLink: () => false }),
      verifyTerminal: async () => ({ identity, qpo: 'terminal', phase7: 'running', knowledge_hook: 'terminal' }),
    })

    await expect(firewall.assertAccessible({ qpoTerminal: true, identity, evaluatorPath: '/evaluator', answerSetPath: '/answers' })).rejects.toThrow(/durable.*terminal/i)
  })

  it('requires a receipt for the same complete attempt identity before evaluator access', async () => {
    const firewall = createAnswerKeyFirewall({
      exists: async () => true,
      lstat: async () => ({ isSymbolicLink: () => false }),
      verifyTerminal: async () => ({ identity: { ...identity, attempt: 1 }, qpo: 'terminal', phase7: 'terminal', knowledge_hook: 'terminal' }),
    })

    await expect(firewall.assertAccessible({ identity, evaluatorPath: '/evaluator', answerSetPath: '/answers' })).rejects.toThrow(/identity/i)
  })
})
