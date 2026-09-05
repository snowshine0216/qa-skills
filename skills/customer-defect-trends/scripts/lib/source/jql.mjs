import { readFileSync } from 'node:fs'

export function loadSourceConfig(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

export function buildPopulationJql(config) {
  const projects = (config.projects ?? []).join(', ')
  const customers = config.requiredFields?.affectedCustomers?.jqlName
  return `issuetype = ${config.issueType} AND ${customers} IS NOT EMPTY AND project IN (${projects})`
}
