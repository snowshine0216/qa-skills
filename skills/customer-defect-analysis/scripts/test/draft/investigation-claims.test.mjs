import { describe, expect, it } from 'vitest'
import {
  investigationResultClaimErrors,
  regressionPhraseForChangeStatus,
} from '../../lib/draft/investigation-claims.mjs'
import { reproducedCommentDraft } from './comment-draft.mjs'
import { baseLedger, provenRegressionLedger } from '../causation/fixtures.mjs'

describe('regressionPhraseForChangeStatus', () => {
  it('maps ledger changeStatus onto the Investigation result classes', () => {
    expect(regressionPhraseForChangeStatus('proven-regression')).toBe('proven')
    expect(regressionPhraseForChangeStatus('suspected-regression')).toBe('suspected')
    expect(regressionPhraseForChangeStatus('no-regression-evidence')).toBe('not-proven')
    expect(regressionPhraseForChangeStatus('unresolved')).toBe('not-proven')
  })
})

describe('investigationResultClaimErrors', () => {
  it('treats not-a-proven-regression as the class even when proven regression is a substring', () => {
    const ledger = baseLedger()
    expect(investigationResultClaimErrors({
      markdown: reproducedCommentDraft(ledger),
      ledger,
    })).toEqual([])
  })

  it('fails closed when Investigation result names a GitHub pull without an introducing candidate', () => {
    const ledger = baseLedger()
    expect(investigationResultClaimErrors({
      markdown: reproducedCommentDraft(ledger, {
        result: '**Result:** This is **not a proven regression**. Introduced by https://github.com/mstr-kiai/mojojs/pull/3337.',
      }),
      ledger,
    })).toEqual([
      'Investigation result cannot name an introducing change without a validated introducing candidate',
    ])
  })

  it('accepts an introducing GitHub pull when the ledger has a validated introducing candidate', () => {
    const ledger = provenRegressionLedger()
    expect(investigationResultClaimErrors({
      markdown: reproducedCommentDraft(ledger, {
        result: '**Result:** This is a **proven regression**. Introduced by https://github.com/mstr-kiai/mojojs/pull/10.',
      }),
      ledger,
    })).toEqual([])
  })
})
