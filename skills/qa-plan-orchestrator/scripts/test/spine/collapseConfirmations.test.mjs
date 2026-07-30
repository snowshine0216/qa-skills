import { describe, expect, it } from 'vitest'
import { CONFIRM_COLLAPSE_ENV, parseConfirmDeclarations, readConfirmDeclarations } from '../../lib/spine/collapseConfirmations.mjs'

const SIGNED = { decidedBy: 'bill', decidedAt: '2026-07-30T00:00:00.000Z' }

describe('readConfirmDeclarations', () => {
  it('reads one declaration per line from the env channel', () => {
    expect(readConfirmDeclarations({ [CONFIRM_COLLAPSE_ENV]: 'a:b=accept\n\n c:d=reject ' }))
      .toEqual(['a:b=accept', 'c:d=reject'])
  })

  it('is empty when the env var is unset', () => {
    expect(readConfirmDeclarations({})).toEqual([])
  })
})

describe('parseConfirmDeclarations', () => {
  it('builds a signed decision per declaration', () => {
    const { decisions, errors } = parseConfirmDeclarations(['delivery:cls=accept'], SIGNED)
    expect(errors).toEqual([])
    expect(decisions['delivery:cls']).toMatchObject({
      verdict: 'accept', decided_by: 'bill', decided_at: '2026-07-30T00:00:00.000Z',
    })
  })

  it('accepts either verdict, case-insensitively', () => {
    const { decisions } = parseConfirmDeclarations(['a:b=ACCEPT', 'c:d=Reject'], SIGNED)
    expect(decisions['a:b'].verdict).toBe('accept')
    expect(decisions['c:d'].verdict).toBe('reject')
  })

  it('carries the rationale through to every decision in the batch', () => {
    const { decisions } = parseConfirmDeclarations(['a:b=accept'], { ...SIGNED, rationale: 'because' })
    expect(decisions['a:b'].rationale).toBe('because')
  })

  it.each([
    ['no verdict', 'a:b'],
    ['no key', '=accept'],
    ['no colon in the key', 'ab=accept'],
    ['an unknown verdict', 'a:b=maybe'],
    ['an empty class', 'a:=accept'],
  ])('reports %s as an error', (_label, raw) => {
    const { errors } = parseConfirmDeclarations([raw], SIGNED)
    expect(errors).toHaveLength(1)
    expect(errors[0]).toContain(raw)
  })

  it('reports EVERY malformed entry, not just the first', () => {
    const { errors } = parseConfirmDeclarations(['bad1', 'bad2=nope', 'a:b=accept'], SIGNED)
    expect(errors).toHaveLength(2)
  })

  it('persists nothing at all when any entry is malformed', () => {
    // All-or-nothing: half a batch applied is worse than none, because the
    // operator's next invocation re-declares everything.
    const { decisions } = parseConfirmDeclarations(['a:b=accept', 'oops'], SIGNED)
    expect(decisions).toEqual({})
  })

  it('rejects one key declared two contradictory ways in a single invocation', () => {
    const { errors } = parseConfirmDeclarations(['a:b=accept', 'a:b=reject'], SIGNED)
    expect(errors[0]).toMatch(/both accept and reject/)
  })

  it('tolerates the SAME verdict declared twice for one key', () => {
    const { decisions, errors } = parseConfirmDeclarations(['a:b=accept', 'a:b=accept'], SIGNED)
    expect(errors).toEqual([])
    expect(decisions['a:b'].verdict).toBe('accept')
  })

  it('refuses an unsigned decision', () => {
    const { errors } = parseConfirmDeclarations(['a:b=accept'], { decidedBy: '', decidedAt: '' })
    expect(errors[0]).toMatch(/decided_by and decided_at/)
  })

  it('refuses a decision signed with only half a signature', () => {
    expect(parseConfirmDeclarations(['a:b=accept'], { decidedBy: 'bill', decidedAt: '' }).errors[0])
      .toMatch(/decided_by and decided_at/)
    expect(parseConfirmDeclarations(['a:b=accept'], { decidedBy: '', decidedAt: 't' }).errors[0])
      .toMatch(/decided_by and decided_at/)
  })
})
