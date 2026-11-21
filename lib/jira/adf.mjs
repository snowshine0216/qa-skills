// Pure ADF (Atlassian Document Format) builders
// Ported from jira-payloads.js (CJS) to ESM — no I/O, no side effects

const textNode = (text, marks) => ({
  type: 'text',
  text,
  ...(marks && marks.length > 0 ? { marks } : {}),
})

const flushTextNode = (content, currentValue) => {
  if (!currentValue) {
    return { content, currentValue: '' }
  }
  return { content: [...content, textNode(currentValue)], currentValue: '' }
}

// CommonMark: an underscore inside a word (snake_case, file paths) never opens or closes emphasis.
const WORD = /[\p{L}\p{N}]/u
const intraword = (text, start, end) =>
  text[start] === '_' && (WORD.test(text[start - 1] ?? '') || WORD.test(text[end + 1] ?? ''))

const parseInlineContent = (text) => {
  let content = []
  let currentValue = ''
  let index = 0

  while (index < text.length) {
    const bold = text.slice(index, index + 2) === '**'
    if (bold) {
      const end = text.indexOf('**', index + 2)
      if (end !== -1) {
        ;({ content, currentValue } = flushTextNode(content, currentValue))
        content = [...content, textNode(text.slice(index + 2, end), [{ type: 'strong' }])]
        index = end + 2
        continue
      }
    }

    const italic = text[index] === '*' || text[index] === '_'
    if (italic) {
      const marker = text[index]
      const end = text.indexOf(marker, index + 1)
      if (end !== -1 && text[end - 1] !== '\\' && !intraword(text, index, end)) {
        ;({ content, currentValue } = flushTextNode(content, currentValue))
        content = [...content, textNode(text.slice(index + 1, end), [{ type: 'em' }])]
        index = end + 1
        continue
      }
    }

    if (text[index] === '[') {
      const closeBracket = text.indexOf(']', index)
      const closeParen = text.indexOf(')', closeBracket + 2)
      const isLink = closeBracket !== -1 && text[closeBracket + 1] === '(' && closeParen !== -1
      if (isLink) {
        ;({ content, currentValue } = flushTextNode(content, currentValue))
        content = [...content, textNode(text.slice(index + 1, closeBracket), [
          { type: 'link', attrs: { href: text.slice(closeBracket + 2, closeParen) } },
        ])]
        index = closeParen + 1
        continue
      }
    }

    if (text[index] === '`') {
      const end = text.indexOf('`', index + 1)
      if (end !== -1) {
        ;({ content, currentValue } = flushTextNode(content, currentValue))
        content = [...content, textNode(text.slice(index + 1, end), [{ type: 'code' }])]
        index = end + 1
        continue
      }
    }

    currentValue += text[index]
    index += 1
  }

  ;({ content } = flushTextNode(content, currentValue))
  return content.length > 0 ? content : [textNode(text)]
}

export const buildParagraphNode = (text) => ({
  type: 'paragraph',
  content: parseInlineContent(text),
})

const tableNode = (lines) => {
  const rows = lines.map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()))
  const headerRow = rows[0]
  const dataRows = rows.slice(2)

  return {
    type: 'table',
    content: [
      {
        type: 'tableRow',
        content: headerRow.map((cell) => ({
          type: 'tableHeader',
          content: [buildParagraphNode(cell)],
        })),
      },
      ...dataRows.map((row) => ({
        type: 'tableRow',
        content: row.map((cell) => ({
          type: 'tableCell',
          content: [buildParagraphNode(cell)],
        })),
      })),
    ],
  }
}

const flushParagraph = (content, paragraphLines) => {
  if (paragraphLines.length === 0) {
    return { content, paragraphLines: [] }
  }
  const text = paragraphLines.join('\n').trim()
  return {
    content: text ? [...content, buildParagraphNode(text)] : content,
    paragraphLines: [],
  }
}

const flushCodeBlock = (content, codeLines, language) => {
  if (codeLines.length === 0) {
    return { content, codeLines: [], codeLanguage: '' }
  }
  return {
    content: [...content, {
      type: 'codeBlock',
      attrs: language ? { language } : {},
      content: [textNode(codeLines.join('\n'))],
    }],
    codeLines: [],
    codeLanguage: '',
  }
}

/**
 * Append a list item, continuing the previous node when it is the same kind of list.
 * Markdown list items that follow each other (blank lines allowed) form one list; emitting one
 * list per item makes Jira restart ordered numbering at 1 on every line.
 */
const appendListItem = (content, listType, text, startNumber = 1) => {
  const item = { type: 'listItem', content: [buildParagraphNode(text)] }
  const last = content[content.length - 1]
  if (last?.type === listType) {
    return [...content.slice(0, -1), { ...last, content: [...last.content, item] }]
  }
  const list = listType === 'orderedList'
    ? { type: listType, attrs: { order: startNumber }, content: [item] }
    : { type: listType, content: [item] }
  return [...content, list]
}

export const markdownToAdf = (markdown) => {
  const lines = markdown.split('\n')
  let content = []
  let paragraphLines = []
  let codeLines = []
  let inCodeBlock = false
  let codeLanguage = ''

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]

    if (line.startsWith('```')) {
      if (inCodeBlock) {
        inCodeBlock = false
        ;({ content, codeLines, codeLanguage } = flushCodeBlock(content, codeLines, codeLanguage))
      } else {
        ;({ content, paragraphLines } = flushParagraph(content, paragraphLines))
        inCodeBlock = true
        codeLanguage = line.slice(3).trim()
      }
      continue
    }

    if (inCodeBlock) {
      codeLines = [...codeLines, line]
      continue
    }

    if (line.trim() === '---') {
      ;({ content, paragraphLines } = flushParagraph(content, paragraphLines))
      content = [...content, { type: 'rule' }]
      continue
    }

    const headingMatch = line.match(/^(#{1,6})\s+(.+)$/)
    if (headingMatch) {
      ;({ content, paragraphLines } = flushParagraph(content, paragraphLines))
      content = [...content, {
        type: 'heading',
        attrs: { level: Math.min(headingMatch[1].length, 6) },
        content: parseInlineContent(headingMatch[2]),
      }]
      continue
    }

    if (/^[\s]*[-*+]\s+/.test(line)) {
      ;({ content, paragraphLines } = flushParagraph(content, paragraphLines))
      content = appendListItem(content, 'bulletList', line.replace(/^[\s]*[-*+]\s+/, ''))
      continue
    }

    const orderedMatch = line.match(/^[\s]*(\d+)\.\s+(.*)$/)
    if (orderedMatch) {
      ;({ content, paragraphLines } = flushParagraph(content, paragraphLines))
      content = appendListItem(content, 'orderedList', orderedMatch[2], Number(orderedMatch[1]))
      continue
    }

    const isTable = line.includes('|')
      && index + 1 < lines.length
      && /^\|?\s*[:-]+[-| :]*\|?$/.test(lines[index + 1])
    if (isTable) {
      ;({ content, paragraphLines } = flushParagraph(content, paragraphLines))
      const tableStart = index
      let cursor = index + 2
      while (cursor < lines.length && lines[cursor].includes('|')) {
        cursor += 1
      }
      const tableLines = lines.slice(tableStart, cursor)
      content = [...content, tableNode(tableLines)]
      index = cursor - 1
      continue
    }

    if (!line.trim()) {
      ;({ content, paragraphLines } = flushParagraph(content, paragraphLines))
      continue
    }

    paragraphLines = [...paragraphLines, line]
  }

  ;({ content } = flushParagraph(content, paragraphLines))
  ;({ content } = flushCodeBlock(content, codeLines, codeLanguage))

  return { version: 1, type: 'doc', content }
}

export const buildMentionNode = (id, text) => ({
  type: 'mention',
  attrs: { id, text: `@${text}` },
})

export const normalizeMentions = (mentions = []) => mentions.map((mention) => {
  const raw = mention.text || mention.displayName || mention.id
  if (!raw) throw new Error('normalizeMentions: mention is missing id, text, and displayName')
  const text = raw.startsWith('@') ? raw : `@${raw}`
  return { id: mention.id, text }
})

const buildCommentContent = ({ text, mentions }) => {
  if (mentions.length === 0) {
    return [textNode(text)]
  }

  const mentionNodes = mentions.reduce((acc, mention) => [
    ...acc,
    { type: 'mention', attrs: { id: mention.id, text: mention.text } },
    textNode(' '),
  ], [])
  return [...mentionNodes.slice(0, -1), textNode(` ${text}`)]
}

// Pure: recursively extract plain text from an ADF node tree
export function adfToText(node) {
  if (!node) return ''
  if (node.type === 'text') return node.text ?? ''
  if (!node.content) return ''
  const sep = node.type === 'doc' || node.type === 'paragraph' ? '\n' : ''
  return node.content.map(adfToText).filter(Boolean).join(sep)
}

export const buildCommentPayload = ({ text, mentions = [] }) => {
  const normalizedMentions = normalizeMentions(mentions)
  return {
    version: 1,
    type: 'doc',
    content: [{
      type: 'paragraph',
      content: buildCommentContent({ text, mentions: normalizedMentions }),
    }],
  }
}
