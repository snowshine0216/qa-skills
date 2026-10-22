// Classification only: inline text is contiguous; actual blocks delimit clauses.
// Unknown nodes make the extraction incomplete, so visible non-text content can
// never disappear into an otherwise explicit acknowledgement.
const BLOCKS = new Set([
  'doc', 'paragraph', 'heading', 'blockquote', 'bulletList', 'orderedList',
  'listItem', 'codeBlock', 'panel', 'table', 'tableRow', 'tableHeader', 'tableCell',
  'expand', 'nestedExpand',
])

const semanticAdfParts = (node) => {
  if (!node || typeof node !== 'object') return { parts: [], complete: false }
  if (node.type === 'text') return { parts: [node.text ?? ''], complete: typeof node.text === 'string' }
  if (node.type === 'hardBreak') return { parts: ['\n'], complete: true }
  const children = Array.isArray(node.content) ? node.content.map(semanticAdfParts) : []
  const block = BLOCKS.has(node.type)
  return {
    parts: [...(block ? [null] : []), ...children.flatMap(child => child.parts), ...(block ? [null] : [])],
    complete: block && Array.isArray(node.content) && children.every(child => child.complete),
  }
}

// Block boundaries cannot be normalized away like a paragraph's soft linebreak.
const appendPart = (blocks, part) => part === null
  ? [...blocks, '']
  : [...blocks.slice(0, -1), blocks.at(-1) + part]

export const commentSemanticBlocks = (comment) => {
  if (comment.body && typeof comment.body === 'object') {
    const { parts, complete } = semanticAdfParts(comment.body)
    return { blocks: parts.reduce(appendPart, ['']), complete }
  }
  const text = comment.bodyText ?? comment.excerpt ?? comment.body ?? ''
  return { blocks: String(text).split(/[\r\n]+/), complete: true }
}
