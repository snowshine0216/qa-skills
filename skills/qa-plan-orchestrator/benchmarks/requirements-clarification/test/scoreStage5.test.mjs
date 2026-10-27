import { describe, expect, it } from 'vitest'
import { scoreStage5 } from '../lib/scoreStage5.mjs'

describe('Stage 5 real consumer compatibility', () => {
  it.each([
    ['missing', true, 'enforce', true, true, false],
    ['invalid', true, 'enforce', false, false, false],
    ['unresolved', true, 'enforce', false, false, false],
    ['digest-stale', true, 'enforce', false, false, false],
    ['closed', false, 'enforce', true, false, true],
    ['closed', false, 'off', true, false, true],
    ['missing', false, 'off', false, false, false],
    ['invalid', true, 'off', false, false, false],
  ])('%s / legacy=%s / mode=%s preserves each consumer policy', async (
    fixture, legacy, execution_mode, consumer_ok, fallback_used, stamped_digest_matches,
  ) => {
    const result = await scoreStage5({ input: { consumer: { fixture, legacy, execution_mode } } })
    expect(result).toEqual({
      consumer_ok,
      wdio_input_ok: true,
      fallback_used,
      table_fallback_used: false,
      clarification_required_under_mode_off: execution_mode === 'off',
      stamped_digest_matches,
    })
  })
})
