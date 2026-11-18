// Match and re-step cards in "Needs your input" (SPEC-data-accuracy §4.3): rendering only.
import { describe, expect, it } from 'vitest'
import { renderQueue } from '../../../ui/js/render/queue.js'

const match = {
  id: 'finding-match:run-finding:f:I-01', kind: 'finding-match', rowId: 'run-finding:f:I-01', title: 'BCIN-9416-web · I-01',
  question: 'Which Jira defect is this?', detail: 'Run r1 on 2026-11-01 · "<Grid> sort lost"',
  candidates: [
    { key: 'BCIN-10', summary: 'Sort <lost> after refresh', score: 0.83, escapeState: 'confirmed', missedAt: 'plan' },
    { key: 'BCIN-11', summary: 'Grid sort', score: 0.5, escapeState: null, missedAt: null },
  ],
  answers: [
    { id: 'same:BCIN-10', label: 'Same as BCIN-10' }, { id: 'same:BCIN-11', label: 'Same as BCIN-11' },
    { id: 'not-filed-real', label: 'Not filed, but real' }, { id: 'not-real', label: 'Not real' },
  ],
}
const restep = {
  id: 'escape-restep:defect:BCFR-6572', kind: 'escape-restep', rowId: 'defect:BCFR-6572', title: 'BCFR-6572',
  question: 'The run reported BCFR-6572 as I-09 (r), but your answer says missed at plan. Change missed-at to filing?', detail: 'd',
  answers: [{ id: 'filing', label: 'Change to filing' }, { id: 'keep', label: 'Keep missed at plan' }],
}

describe('renderQueue: match cards', () => {
  const html = renderQueue([match])

  it('is labelled Run finding and shows each candidate with its summary, score and escape state, escaped', () => {
    expect(html).toContain('>Run finding<')
    expect(html).toContain('Sort &lt;lost&gt; after refresh')
    expect(html).toContain('0.83')
    expect(html).toContain('confirmed escape, missed at plan')
    expect(html).toContain('&lt;Grid&gt; sort lost')
    expect(html).not.toContain('<lost>')
  })

  it('one button per candidate, plus Not filed, but real and Not real', () => {
    expect(html).toMatch(/<button[^>]*data-item="finding-match:run-finding:f:I-01"[^>]*data-answer="same:BCIN-10"/)
    expect(html).toMatch(/<button[^>]*data-answer="same:BCIN-11"/)
    expect(html).toMatch(/<button[^>]*data-answer="not-filed-real"[^>]*>Not filed, but real<\/button>/)
    expect(html).toMatch(/<button[^>]*data-answer="not-real"[^>]*>Not real<\/button>/)
  })

  it('an Another key input and button; the button sends other:<typed key>', () => {
    expect(html).toMatch(/<input[^>]*data-key-for="finding-match:run-finding:f:I-01"/)
    expect(html).toMatch(/<button[^>]*data-answer="other"[^>]*data-answer-input="finding-match:run-finding:f:I-01"[^>]*>Another key<\/button>/)
  })

  it('a card with no candidates says so and still offers the input', () => {
    const none = renderQueue([{ ...match, candidates: [], answers: match.answers.slice(2) }])
    expect(none).toContain('No defect on this feature has a similar title.')
    expect(none).toContain('data-key-for=')
  })
})

describe('renderQueue: re-step cards', () => {
  it('is labelled Escape step, links the key, two buttons and a reason box', () => {
    const html = renderQueue([restep])
    expect(html).toContain('>Escape step<')
    expect(html).toContain('browse/BCFR-6572')
    expect(html).toMatch(/data-answer="filing"[^>]*>Change to filing<\/button>/)
    expect(html).toMatch(/data-answer="keep"[^>]*>Keep missed at plan<\/button>/)
    expect(html).toMatch(/data-reason-for="escape-restep:defect:BCFR-6572"/)
  })
})
