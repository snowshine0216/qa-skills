// PURE: Selected TC rows → ConfigFile XML. Group by spec; ids are first-appearance order.

const present = (value) => String(value ?? '').trim()

function specBasename(spec) {
  const parts = present(spec).split(/[/\\]/)
  return parts[parts.length - 1]
}

function unbracketXmlId(xmlId) {
  const trimmed = present(xmlId)
  if (trimmed.length >= 2 && trimmed.startsWith('[') && trimmed.endsWith(']')) {
    return trimmed.slice(1, -1).trim()
  }
  return trimmed
}

function suiteId(index) {
  return String(index + 1).padStart(2, '0')
}

function groupRowsBySpec(rows) {
  const list = Array.isArray(rows) ? rows : []
  return list.reduce((suites, row) => {
    const spec = specBasename(row?.spec)
    const xmlId = unbracketXmlId(row?.xmlId)
    if (!spec || !xmlId) return suites
    const match = suites.findIndex((suite) => suite.spec === spec)
    if (match < 0) return [...suites, { spec, xmlIds: [xmlId] }]
    return suites.map((suite, index) => (
      index === match ? { ...suite, xmlIds: [...suite.xmlIds, xmlId] } : suite
    ))
  }, [])
}

function renderSuite(suite, index) {
  return [
    `    <TestSuite id='${suiteId(index)}' name='${suite.spec}'>`,
    ...suite.xmlIds.map((xmlId) => `        <TC>${xmlId}</TC>`),
    '    </TestSuite>',
  ].join('\n')
}

/**
 * Pure: ConfigFile XML from Selected TC rows. TC text is unbracketed.
 *
 * @param {Array<{ xmlId?: string, spec?: string }>} rows
 * @returns {string}
 */
export function renderConfigXml(rows) {
  const suites = groupRowsBySpec(rows)
  return [
    '<?xml version="1.0" encoding="utf-8" ?>',
    '<root>',
    ...suites.map((suite, index) => renderSuite(suite, index)),
    '</root>',
  ].join('\n') + '\n'
}
