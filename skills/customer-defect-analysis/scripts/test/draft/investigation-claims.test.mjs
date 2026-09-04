import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  investigationResultClaimErrors,
  regressionPhraseForChangeStatus,
} from '../../lib/draft/investigation-claims.mjs'
import { reproducedCommentDraft } from './comment-draft.mjs'
import { baseLedger, provenRegressionLedger } from '../causation/fixtures.mjs'

const EVALS_JSON = fileURLToPath(new URL('../../../evals/evals.json', import.meta.url))
const LOCK_TEMPLATE = fileURLToPath(new URL('../../../templates/complaint-lock.json', import.meta.url))
const EVAL_12_DRAFT = fileURLToPath(new URL('./fixtures/eval-12-bcda-11479-editor.md', import.meta.url))

const LOCK_11479 = Object.freeze({
  schemaVersion: 1,
  primary: {
    surface: 'authoring',
    objectKind: 'grid',
    objectId: null,
    symptom: 'Required Filter On lists only Advanced Expression; Disable lists grid columns',
    evidence: ['ticket/description.md'],
  },
  secondary: Object.freeze([
    Object.freeze({
      surface: 'consumption',
      objectKind: 'field-group',
      objectId: '2B9B600F5D486487DD4E50A46B5C63B6',
      symptom: 'Submit highlights the whole Approval Comments column',
      evidence: ['ticket/description.md'],
    }),
  ]),
})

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

  it('does not add identity errors when lock is missing', () => {
    const ledger = baseLedger()
    expect(investigationResultClaimErrors({
      markdown: reproducedCommentDraft(ledger),
      ledger,
    })).toEqual([])
    expect(investigationResultClaimErrors({
      markdown: reproducedCommentDraft(ledger),
      ledger,
      lock: null,
    })).toEqual([])
  })

  it('does not add identity errors for a placeholder or invalid lock', () => {
    const ledger = baseLedger()
    const placeholder = JSON.parse(readFileSync(LOCK_TEMPLATE, 'utf8'))
    expect(investigationResultClaimErrors({
      markdown: reproducedCommentDraft(ledger),
      ledger,
      lock: placeholder,
    })).toEqual([])
  })

  it('fails when Investigation result omits lock.primary surface, objectKind, or symptom', () => {
    const ledger = baseLedger()
    expect(investigationResultClaimErrors({
      markdown: reproducedCommentDraft(ledger),
      ledger,
      lock: LOCK_11479,
    })).toEqual([
      'Investigation result first paragraph must restate lock.primary.surface',
      'Investigation result first paragraph must restate lock.primary.objectKind',
      'Investigation result first paragraph must restate lock.primary.symptom',
    ])
  })

  it('fails a 11479 posted-comment draft that leads with Submit whole-column highlighting', () => {
    const ledger = baseLedger()
    expect(investigationResultClaimErrors({
      markdown: reproducedCommentDraft(ledger, {
        result: '**Result:** Reproduced on the customer document. Submit highlights the whole Approval Comments column. This is **not a proven regression**.',
      }),
      ledger,
      lock: LOCK_11479,
    })).toEqual(expect.arrayContaining([
      'Investigation result first paragraph must restate lock.primary.surface',
      'Investigation result first paragraph must restate lock.primary.objectKind',
      'Investigation result first paragraph must restate lock.primary.symptom',
      'Investigation result first paragraph cannot treat lock.secondary as the defect',
    ]))
  })

  it('accepts the eval-12 editor-leading draft with the 11479 lock', () => {
    const ledger = baseLedger()
    expect(investigationResultClaimErrors({
      markdown: readFileSync(EVAL_12_DRAFT, 'utf8'),
      ledger,
      lock: LOCK_11479,
    })).toEqual([])
  })

  it('allows secondary text in the first paragraph only when the primary symptom is restated', () => {
    const ledger = baseLedger()
    expect(investigationResultClaimErrors({
      markdown: reproducedCommentDraft(ledger, {
        result: '**Result:** The authoring grid complaint is Required Filter On lists only Advanced Expression; Disable lists grid columns. Submit highlights the whole Approval Comments column is nearby-split. This is **not a proven regression**.',
      }),
      ledger,
      lock: LOCK_11479,
    })).toEqual([])
  })
})

describe('eval 12', () => {
  it('covers BCDA-11479 editor/grid versus TSE consumption steps', () => {
    const evals = JSON.parse(readFileSync(EVALS_JSON, 'utf8')).evals
    const eval12 = evals.find((item) => item.id === 12)
    expect(eval12).toBeDefined()
    expect(eval12.prompt).toMatch(/BCDA-11479/)
    expect(eval12.prompt).toMatch(/Transaction Conditions editor/i)
    expect(eval12.prompt).toMatch(/grid/)
    expect(eval12.prompt).toMatch(/Required Filter On/)
    expect(eval12.prompt).toMatch(/03\. Approval Screen V1/)
    expect(eval12.expected_output).toMatch(/ticket-internal split/i)
    expect(eval12.expected_output).toMatch(/complaint-lock/)
    expect(eval12.expected_output).toMatch(/nearby-split/)
    expect(eval12.expected_output).toMatch(/RCA not started/)
    expect(eval12.expectations.join('\n')).toMatch(/split/)
    expect(eval12.expectations.join('\n')).toMatch(/complaint-lock/)
    expect(eval12.expectations.join('\n')).toMatch(/nearby-split/)
    expect(eval12.expectations.join('\n')).toMatch(/RCA/)
    expect(eval12.expectations.join('\n')).toMatch(/Required Filter On/)
    expect(eval12.expectations.join('\n')).toMatch(/whole-column highlighting/)
  })
})
