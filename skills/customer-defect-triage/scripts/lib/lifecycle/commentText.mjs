// Classification only: inline text is contiguous; actual blocks delimit clauses.
// Unknown nodes make the extraction incomplete, so visible non-text content can
// never disappear into an otherwise explicit acknowledgement.
const BLOCKS = new Set([
  'doc', 'paragraph', 'heading', 'blockquote', 'bulletList', 'orderedList',
  'listItem', 'codeBlock', 'panel', 'table', 'tableRow', 'tableHeader', 'tableCell',
  'expand', 'nestedExpand',
])

const semanticAdfText = (node) => {
  if (!node || typeof node !== 'object') return { text: '', complete: false }
  if (node.type === 'text') return { text: node.text ?? '', complete: typeof node.text === 'string' }
  if (node.type === 'hardBreak') return { text: '\n', complete: true }
  const children = Array.isArray(node.content) ? node.content.map(semanticAdfText) : []
  const block = BLOCKS.has(node.type)
  return {
    text: children.map(child => child.text).join('') + (block ? '\n' : ''),
    complete: block && Array.isArray(node.content) && children.every(child => child.complete),
  }
}

export const commentSemanticText = (comment) => {
  if (comment.body && typeof comment.body === 'object') return semanticAdfText(comment.body)
  return { text: comment.bodyText ?? comment.excerpt ?? comment.body ?? '', complete: true }
}
