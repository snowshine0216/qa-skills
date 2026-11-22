// @vitest-environment jsdom
// The fix episode table names the 'proposal-only' outcome (settle/fixOutcome.mjs, owner D7: never
// abandoned, out of fix.success) in words, with a neutral tone, never as the raw value.
import { describe, expect, it } from 'vitest'
import { fixSection } from '../../../ui/js/render/fnFixes.js'

const fix = { tc: 'J_01', origin: 'areview', date: '2026-11-21', ending: 'proposal-only', pr: null, outcome: 'proposal-only', proposalReason: null }

describe('fix episodes: proposal-only outcome', () => {
  it('reads "proposal only (out of fix success)" in a neutral chip', () => {
    document.body.innerHTML = fixSection([fix], {})
    const cells = [...document.querySelectorAll('tbody td')].map((td) => td.textContent.trim())
    expect(cells).toContain('proposal only (out of fix success)')
    expect(cells).not.toContain('proposal-only')
    expect(document.querySelector('tbody .chip')?.className ?? '').not.toMatch(/pending|fail/)
  })
})
