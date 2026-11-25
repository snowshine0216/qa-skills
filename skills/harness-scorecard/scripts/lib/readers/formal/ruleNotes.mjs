// Each rule's plain words from a TLA+ module: the "\* RULE_NAME (sources): text" comment lines just before its
// definition. Pure. names: the rules to look for (the cfg INVARIANTs); a rule with no comment block, or an empty
// one, is left out (the tab shows "not recorded"). The "NAME (sources):" lead is taken off; a comment that does
// not start with the name is kept whole ("Q5: a removal ...").
const COMMENT = /^\s*\\\*\s?(.*)$/

const definitionLine = (lines, name) => lines.findIndex((line) => line.startsWith(`${name} ==`))

const blockAbove = (lines, at) => {
  const above = lines.slice(0, at).reverse()
  const end = above.findIndex((line) => !COMMENT.test(line))
  return (end < 0 ? above : above.slice(0, end)).reverse().map((line) => COMMENT.exec(line)[1].trim())
}

// After the name: an optional balanced "( ... )" group, then an optional ":".
const afterParens = (text) => {
  if (!text.startsWith('(')) return text
  const close = [...text].reduce((acc, ch, i) => {
    if (acc.at !== null) return acc
    const depth = acc.depth + (ch === '(' ? 1 : ch === ')' ? -1 : 0)
    return { depth, at: depth === 0 ? i : null }
  }, { depth: 0, at: null }).at
  return close === null ? text : text.slice(close + 1)
}

const withoutLead = (text, name) => {
  if (!text.startsWith(name)) return text
  return afterParens(text.slice(name.length).trimStart()).replace(/^\s*:/, '').trim()
}

export const parseRuleNotes = (text, names) => {
  if (typeof text !== 'string' || !Array.isArray(names)) return {}
  const lines = text.split('\n')
  const notes = names.map((name) => {
    const at = definitionLine(lines, name)
    return [name, at < 0 ? '' : withoutLead(blockAbove(lines, at).join(' ').trim(), name)]
  })
  return Object.fromEntries(notes.filter(([, note]) => note))
}
