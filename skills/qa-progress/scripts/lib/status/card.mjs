// Compact, read-only Markdown status card. Never renders an inferred all-clear.
const labelOf = item => (item.selection?.release ? `${item.sourceId} ${item.selection.release}` : item.sourceId)

const successPart = item => (item.lastSuccessful ? `last successful ${item.lastSuccessful.asOf}` : 'no successful read yet')

function matchesPart(item) {
  if (item.currentMatches === null || item.currentMatches === undefined) return 'current matches unknown'
  if (item.currentMatches === 0) return '0 current matches (not a whole-quarter zero)'
  return `${item.currentMatches} current matches`
}

const memberPart = item => {
  const members = item.members ?? []
  const count = state => members.filter(member => member.membership === state).length
  return `members ${count('member')} / excluded ${count('excluded')} / unknown ${count('unknown')}`
}

const lineOf = item => `- ${labelOf(item)}: ${item.status}; ${successPart(item)}; ${matchesPart(item)}; ` +
  `${memberPart(item)}; gaps ${(item.gaps ?? []).length}`

export const renderCard = inventories => ['## QA progress sources', ...inventories.map(lineOf),
  'Source receipts prove the recorded read only; permissions and complete history remain unproven.'].join('\n')
