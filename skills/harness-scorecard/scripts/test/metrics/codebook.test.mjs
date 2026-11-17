// Escape codebook (SPEC-stage-3 §5). Pure: markdown → codes; only a signed file counts.
import { describe, expect, it } from 'vitest'
import { CODEBOOK_TARGET, codeBucket, codebookOrNull, codebookStatus, parseCodebook } from '../../lib/metrics/codebook.mjs'

const SIGNED = `# Escape codebook

| code | label | definition |
|---|---|---|
| \`stale-plan\` | Stale plan | The plan predates a design change. |
| env-gap | Environment gap | The run had no environment for the path. |

Signed: owner, 2026-11-20
`

describe('parseCodebook', () => {
  it('reads the codes and the signature date of a signed file', () => {
    expect(parseCodebook(SIGNED)).toEqual({
      signed: true, signedOn: '2026-11-20',
      codes: [
        { code: 'stale-plan', label: 'Stale plan', definition: 'The plan predates a design change.' },
        { code: 'env-gap', label: 'Environment gap', definition: 'The run had no environment for the path.' },
      ],
    })
  })

  it('a file with no signature line is unsigned (the agent proposal has none)', () => {
    const parsed = parseCodebook(SIGNED.replace('Signed: owner, 2026-11-20', ''))
    expect(parsed).toMatchObject({ signed: false, signedOn: null })
    expect(parsed.codes).toHaveLength(2)
  })

  it('an empty or malformed signature does not count', () => {
    expect(parseCodebook(SIGNED.replace('Signed: owner, 2026-11-20', 'Signed:  Date:')).signed).toBe(false)
    expect(parseCodebook(SIGNED.replace('2026-11-20', '2026-13-40')).signed).toBe(false)
    expect(parseCodebook(SIGNED.replace('2026-11-20', 'soon')).signed).toBe(false)
  })

  it('skips rows whose code is not lower-kebab, has no label, or repeats an earlier code', () => {
    const md = `| code | label | definition | examples |
|---|---|---|---|
| ok-code | OK | fine | BCIN-1 |
| Bad Code | Bad | upper case and space | |
| 9lead | Bad | leading digit | |
| no-label |  | missing label | |
| ok-code | Again | duplicate | |

Signed: owner, 2026-11-20`
    expect(parseCodebook(md).codes).toEqual([{ code: 'ok-code', label: 'OK', definition: 'fine' }])
  })

  it('no table at all → no codes', () => {
    expect(parseCodebook('Signed: owner, 2026-11-20\n')).toEqual({ signed: true, signedOn: '2026-11-20', codes: [] })
    expect(parseCodebook('')).toEqual({ signed: false, signedOn: null, codes: [] })
  })
})

describe('codebookOrNull: only a signed file with codes is a codebook', () => {
  it('signed with codes → the codebook; unsigned, empty or missing → null', () => {
    expect(codebookOrNull(SIGNED)).toMatchObject({ signed: true, codes: [{ code: 'stale-plan' }, { code: 'env-gap' }] })
    expect(codebookOrNull(SIGNED.replace('Signed: owner, 2026-11-20', ''))).toBeNull()
    expect(codebookOrNull('Signed: owner, 2026-11-20\n')).toBeNull()
    expect(codebookOrNull(null)).toBeNull()
  })
})

describe('codeBucket: where an escape counts', () => {
  const codebook = codebookOrNull(SIGNED)
  it('a current code → itself; a code no longer in the codebook → code-retired; none → not-coded', () => {
    expect(codeBucket(codebook, 'env-gap')).toBe('env-gap')
    expect(codeBucket(codebook, 'old-code')).toBe('code-retired')
    expect(codeBucket(codebook, undefined)).toBe('not-coded')
    expect(codeBucket(codebook, null)).toBe('not-coded')
  })
})

describe('codebookStatus: the page line', () => {
  it('no codebook → not signed, k of about 10 confirmed escapes, no codes', () => {
    expect(CODEBOOK_TARGET).toBe(10)
    expect(codebookStatus(null, 3)).toEqual({ signed: false, signedOn: null, confirmed: 3, target: 10, codes: [] })
  })
  it('a signed codebook → signed, its date and codes', () => {
    expect(codebookStatus(codebookOrNull(SIGNED), 12)).toEqual({
      signed: true, signedOn: '2026-11-20', confirmed: 12, target: 10,
      codes: [{ code: 'stale-plan', label: 'Stale plan' }, { code: 'env-gap', label: 'Environment gap' }],
    })
  })
})
