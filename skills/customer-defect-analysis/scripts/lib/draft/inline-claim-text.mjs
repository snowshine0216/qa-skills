import MarkdownIt from 'markdown-it'

function visibleTokenText(token) {
  if (token.type === 'softbreak' || token.type === 'hardbreak') return '\n'
  if (token.type === 'text' || token.type === 'code_inline') return token.content
  return ''
}

// Keep link destinations separate from labels so a linked word cannot split a claim.
export function inlineClaimText(markdown) {
  const parser = new MarkdownIt({ linkify: true })
  // Display decoding must not turn a literal candidate URL into a different identity.
  parser.normalizeLink = (url) => url
  parser.normalizeLinkText = (url) => url
  const tokens = parser.parse(String(markdown ?? ''), {})
  const visible = tokens.map((token) => token.children
    ? token.children.map(visibleTokenText).join('')
    : ['fence', 'code_block'].includes(token.type) ? token.content : '').join('\n')
  const links = tokens.flatMap((token) => token.children ?? [])
    .filter((token) => token.type === 'link_open')
    .map((token) => token.attrGet('href'))
  return [visible.replace(/\s+/g, ' '), ...links].join('\n')
}
