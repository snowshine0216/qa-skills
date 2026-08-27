// PURE: selected_cases → ConfigFile XML with every case id and spec basename.
import { posix } from 'node:path'

function listed(value) {
  return Array.isArray(value) ? value : []
}

function suiteId(index) {
  return String(index + 1).padStart(2, '0')
}

function groupCases(selectedCases) {
  return listed(selectedCases).reduce((suites, item) => {
    const specPath = String(item?.spec_path ?? '').trim()
    const id = String(item?.id ?? '').trim()
    if (!specPath || !id) return suites
    const match = suites.findIndex((suite) => suite.specPath === specPath)
    if (match < 0) return [...suites, { specPath, ids: [id] }]
    return suites.map((suite, index) => (
      index === match ? { ...suite, ids: [...suite.ids, id] } : suite
    ))
  }, [])
}

function renderSuite(suite, index) {
  const name = posix.basename(suite.specPath)
  return [
    `    <TestSuite id="${suiteId(index)}" name="${name}">`,
    ...suite.ids.map((id) => `        <TC>${id}</TC>`),
    '    </TestSuite>',
  ].join('\n')
}

export function renderContractConfigXml(selectedCases) {
  const suites = groupCases(selectedCases)
  return [
    '<?xml version="1.0" encoding="utf-8" ?>',
    '<root>',
    ...suites.map((suite, index) => renderSuite(suite, index)),
    '</root>',
  ].join('\n') + '\n'
}
