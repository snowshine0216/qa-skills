// Pattern notes (SPEC-report-render "Layout"): the page paragraph `<p><b>Pattern notes.</b> A) …
// B) …</p>` (one note per line, as the ref writes them) and the `.pat` lines on every card a note
// names. Pure; the text is the synthesizer's, escaped. A failed synthesis shows its fallback
// line; a run without synthesis (rules only, --no-judge) shows a dash.
import { esc, proseHtml } from './escape.mjs'
import { unavailableText } from '../judgment/synthValidate.mjs'

const noteLine = (n) => `${esc(n.letter)}) ${proseHtml(n.text)}`

/** @param {{ patternNotes: object[], patternUnavailable: string|null }} model */
export const renderPatternNotes = ({ patternNotes, patternUnavailable }) => {
  if (patternUnavailable) return `<p><b>Pattern notes.</b> ${esc(unavailableText(patternUnavailable))}</p>`
  const text = patternNotes.length > 0 ? patternNotes.map(noteLine).join('\n') : '—'
  return `<p><b>Pattern notes.</b> ${text}</p>`
}

/** The notes naming any case of `card`, in letter order. */
export const notesOfCard = (card, notes = []) => {
  const ids = new Set(card.cases.map((k) => k.caseId))
  return notes.filter((n) => n.caseIds.some((id) => ids.has(id)))
}

/** The `.pat` divs of a card's pattern notes. */
export const cardPatterns = (card, notes) => notesOfCard(card, notes).map((n) => `<div class="pat">${noteLine(n)}</div>`).join('')
