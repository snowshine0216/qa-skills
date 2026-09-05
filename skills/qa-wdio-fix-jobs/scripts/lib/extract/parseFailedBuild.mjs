import { readFileSync } from 'node:fs'
import { isMainModule } from '../../../../../lib/isMainModule.mjs'

function stringValue(value) {
  return value == null ? '' : String(value)
}

function fromDefinitions(jobJson) {
  const parameters = {}
  for (const property of jobJson?.property ?? []) {
    for (const definition of property.parameterDefinitions ?? []) {
      if (!definition?.name) continue
      parameters[definition.name] = stringValue(definition.defaultParameterValue?.value)
    }
  }
  return parameters
}

function fromParameterMap(source) {
  if (!source || Array.isArray(source) || typeof source !== 'object') return {}
  return { ...source }
}

function fromActions(statusJson) {
  const parameters = {}
  for (const action of statusJson?.actions ?? []) {
    for (const parameter of action.parameters ?? []) {
      if (!parameter?.name) continue
      parameters[parameter.name] = stringValue(parameter.value)
    }
  }
  return parameters
}

function mergeParameters(jobJson, statusJson) {
  return {
    ...fromDefinitions(jobJson),
    ...fromParameterMap(jobJson?.parameters),
    ...fromParameterMap(statusJson?.parameters),
    ...fromActions(statusJson),
  }
}

function lastMatch(text, regex) {
  let last = null
  for (const match of String(text).matchAll(regex)) last = match
  return last
}

function stripQuotes(value) {
  return value.replace(/^['"]|['"]$/g, '')
}

function extractEqualsFlag(text, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = String(text).match(new RegExp(`${escaped}=(\\S+)`))
  return match ? stripQuotes(match[1]) : null
}

function extractFailedTcs(text) {
  const match = lastMatch(text, /Failed test cases:\s*(.*)$/gim)
  if (!match) return []
  return match[1].split(',').map((id) => id.trim()).filter(Boolean)
}

function extractSpectreUrls(text) {
  const urls = []
  const seen = new Set()
  for (const match of String(text).matchAll(/Visit (https?:\/\/\S+)/gi)) {
    const url = match[1].replace(/[.,;:)]+$/, '')
    if (seen.has(url)) continue
    seen.add(url)
    urls.push(url)
  }
  return urls
}

function sectionAfterLast(text, markerRe) {
  const match = lastMatch(text, markerRe)
  if (!match) return ''
  const rest = String(text).slice(match.index + match[0].length)
  const next = rest.search(/\n--- .+ ---/)
  return next < 0 ? rest : rest.slice(0, next)
}

function extractAssertionLines(text) {
  const detail = sectionAfterLast(text, /---\s*Failed Detail\s*---/gi)
  if (!detail) return []
  return detail
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('Failed:'))
}

export function parseFailedBuild({ jobJson, statusJson, consoleText } = {}) {
  const text = consoleText == null ? '' : String(consoleText)
  return {
    parameters: mergeParameters(jobJson, statusJson),
    baseUrl: extractEqualsFlag(text, '--baseUrl'),
    testerUsername: extractEqualsFlag(text, '--params.credentials.username'),
    failedTcs: extractFailedTcs(text),
    spectreUrls: extractSpectreUrls(text),
    assertionLines: extractAssertionLines(text),
  }
}

function parseCli(argv) {
  let consoleFile = null
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--console-file') {
      consoleFile = argv[i + 1] ?? null
      i += 1
    }
  }
  return { consoleFile }
}

function main(argv = process.argv.slice(2)) {
  const { consoleFile } = parseCli(argv)
  if (!consoleFile) {
    console.error('Usage: parseFailedBuild.mjs --console-file <path>')
    process.exit(1)
  }
  const consoleText = readFileSync(consoleFile, 'utf8')
  process.stdout.write(`${JSON.stringify(parseFailedBuild({ consoleText }), null, 2)}\n`)
}

if (isMainModule(import.meta.url)) main()
