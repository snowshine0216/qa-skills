import { describe, expect, it } from 'vitest'
import { revertOf } from '../../../lib/readers/github/revert.mjs'

const pr = { number: 25436, title: 'QAC-569; TC85322 Sort settle + BCIN-152_07 Custom Sort', createdAt: '2026-10-30T08:00:00Z' }
const later = (fields) => ({ number: 25500, title: '', body: '', createdAt: '2026-11-02T10:00:00Z', ...fields })

describe('revertOf', () => {
  it('finds a later revert that names the PR number', () => {
    const candidates = [later({ title: 'QAC-569; undo sort settle', body: 'Reverts mstr-kiai/web-dossier#25436' })]
    expect(revertOf(pr, candidates)).toBe(25500)
  })

  it('finds a later revert that quotes the PR title (the GitHub revert button)', () => {
    expect(revertOf(pr, [later({ title: `Revert "${pr.title}"` })])).toBe(25500)
  })

  it('accepts a pull URL as the number reference', () => {
    expect(revertOf(pr, [later({ body: 'This reverts https://github.com/mstr-kiai/web-dossier/pull/25436 .' })])).toBe(25500)
  })

  it('ignores a revert of another PR, a longer number, an earlier PR and a non-revert', () => {
    const candidates = [
      later({ title: 'Revert "BCIN-1; something else"', body: 'Reverts mstr-kiai/web-dossier#25000' }),
      later({ title: 'Revert x', body: 'Reverts #254360' }),
      later({ number: 25400, title: 'Revert', body: '#25436', createdAt: '2026-10-29T00:00:00Z' }),
      later({ title: 'QAC-569; follow-up to #25436' }),
      { ...pr, title: `Revert "${pr.title}"` },
    ]
    expect(revertOf(pr, candidates)).toBeNull()
  })
})
