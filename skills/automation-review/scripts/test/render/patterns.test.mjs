import { describe, it, expect } from 'vitest'
import { validateRunSummary } from '../../../../../lib/qa-review/index.mjs'
import { buildCards } from '../../lib/render/cards.mjs'
import { renderCard } from '../../lib/render/card.mjs'
import { notesOfCard, renderPatternNotes } from '../../lib/render/patterns.mjs'
import { renderRun } from '../../lib/render/renderRun.mjs'
import { exampleInput } from './fixtures/exampleInput.mjs'
import { syntheticCases, syntheticProfile, syntheticRun } from './fixtures/synthetic.mjs'

const NOTES = [
  { letter: 'A', text: 'Grid selectors drift <again>\nacross builds.', caseIds: ['x:1'] },
  { letter: 'B', text: 'Env outage.', caseIds: ['x:2'] },
]

describe('renderPatternNotes', () => {
  it('lists the notes as the ref does: A) … then B) … on their own lines inside one <p>, escaped', () => {
    expect(renderPatternNotes({ patternNotes: NOTES, patternUnavailable: null }))
      .toBe('<p><b>Pattern notes.</b> A) Grid selectors drift &lt;again&gt;<br>across builds.\nB) Env outage.</p>')
  })

  it('shows a dash when the run had no synthesis or no pattern', () => {
    expect(renderPatternNotes({ patternNotes: [], patternUnavailable: null })).toBe('<p><b>Pattern notes.</b> —</p>')
  })

  it('shows the fallback when synthesis failed, escaped', () => {
    expect(renderPatternNotes({ patternNotes: [], patternUnavailable: 'headline: contains a placeholder "‹x›" & more' }))
      .toBe('<p><b>Pattern notes.</b> Pattern notes unavailable (synthesis output invalid: headline: contains a placeholder &quot;‹x›&quot; &amp; more)</p>')
  })
})

describe('pattern notes on cards (.pat)', () => {
  const cases = syntheticCases()
  const cards = buildCards(cases, ['ViewA'])
  const cluster = cards.find((c) => c.cases.length === 3)
  const notes = [
    { letter: 'A', text: 'Grid cluster pattern.', caseIds: [cluster.cases[1].caseId] },
    { letter: 'B', text: 'Unrelated.', caseIds: ['nope'] },
    { letter: 'C', text: 'Grid again.', caseIds: [cluster.cases[0].caseId, cluster.cases[2].caseId] },
  ]

  it('a card gets every note naming any of its cases', () => {
    expect(notesOfCard(cluster, notes).map((n) => n.letter)).toEqual(['A', 'C'])
    expect(notesOfCard(cards[0], notes)).toEqual([])
  })

  it('renders each note as a .pat with its letter, after the existing pending note', () => {
    const html = renderCard(cluster, { profile: syntheticProfile, children: syntheticRun().gather.children, cards, patternNotes: notes })
    expect(html).toContain('</div><div class="pat">pending judgment</div><div class="pat">A) Grid cluster pattern.</div><div class="pat">C) Grid again.</div>\n<table class="kv">')
  })

  it('renders no pattern .pat when no note names the card', () => {
    const html = renderCard(cards[0], { profile: syntheticProfile, children: [], cards, patternNotes: notes })
    expect(html).not.toMatch(/class="pat">[A-Z]\) /)
  })
})

describe('renderRun with a synthesis', () => {
  const base = exampleInput()
  const first = base.cases[0]
  const synthesis = { status: 'ok', patternNotes: [{ letter: 'A', text: 'One pattern.', caseIds: [first.caseId] }], headline: 'Run headline: 3 < 5 & "co"', error: null }

  it('puts the notes on the page and in the summary, the headline in the meta line (escaped), .pat on the referenced card', () => {
    const out = renderRun(exampleInput({ synthesis }))
    expect(out.errors).toEqual([])
    expect(out.html).toContain('<p><b>Pattern notes.</b> A) One pattern.</p>')
    expect(out.html).toMatch(/<p class="muted">QE: Example QE · [^\n]* · Run headline: 3 &lt; 5 &amp; &quot;co&quot;<\/p>/)
    const card = out.cards.find((c) => c.cases.some((k) => k.caseId === first.caseId))
    expect(out.html).toMatch(new RegExp(`<section class="card" id="${card.id}"[^\\n]*\\n<div class="ch">.*<div class="pat">A\\) One pattern\\.</div>`))
    expect(out.summary.patternNotes).toEqual(synthesis.patternNotes)
    expect(validateRunSummary(out.summary).errors).toEqual([])
    expect(out.html).not.toContain('{{')
  })

  it('an unavailable synthesis renders the fallback, no headline, empty summary notes', () => {
    const out = renderRun(exampleInput({ synthesis: { status: 'unavailable', patternNotes: [], headline: null, error: 'output: missing (judgment/out/_synth.json)' } }))
    expect(out.errors).toEqual([])
    expect(out.html).toContain('<p><b>Pattern notes.</b> Pattern notes unavailable (synthesis output invalid: output: missing (judgment/out/_synth.json))</p>')
    expect(out.summary.patternNotes).toEqual([])
  })
})
