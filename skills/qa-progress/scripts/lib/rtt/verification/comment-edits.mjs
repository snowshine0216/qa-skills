import { providerCommentId, parsedComment } from './comment-facts.mjs'
import { issueAssociationProved } from './relevance.mjs'

function originalFacts(event) {
  if (!issueAssociationProved(event)) return []
  const originals = [event.original, ...(event.originals ?? [])].filter(Boolean)
  return originals.flatMap(original => {
    if (original.site !== event.identity.site || !issueAssociationProved({ ...event, original })) return []
    return (original.comments?.entries ?? []).flatMap(comment => {
      const id = providerCommentId(comment.id), parsed = parsedComment(comment)
      if (!id || !parsed.ok) return []
      return [{ family: `rtt:${event.identity.site}:${event.identity.issueId}:comment:${id}`,
        meaning: JSON.stringify([parsed.outcome, parsed.code, parsed.note]) }]
    })
  })
}

// Compare provider originals, never normalized revisions or effective corrections.
export function qualifyCommentEdits(events) {
  const facts = events.flatMap(originalFacts)
  const edited = new Set(facts.filter(fact => facts.some(other =>
    other.family === fact.family && other.meaning !== fact.meaning)).map(fact => fact.family))
  return events.map(event => !edited.has(event.eventId) ? event : { ...event, eventTime: null,
    gaps: [...event.gaps.filter(gap => gap.code !== 'verification-comment-edited'),
      { code: 'verification-comment-edited',
        action: 'Retain original comment revisions; obtain independent proof of when the edited verification occurred.' }] })
}
