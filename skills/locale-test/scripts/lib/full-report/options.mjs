import { isAbsolute } from 'node:path'

const optionNames = Object.freeze({
  '--scenario1-run': 'scenario1Run',
  '--scenario2-run': 'scenario2Run',
  '--output-dir': 'outputDir',
})

function optionPairs(args) {
  if (args.length % 2 !== 0) throw new Error(`${args.at(-1)} requires a value`)
  return Array.from({ length: args.length / 2 }, (_, index) => args.slice(index * 2, index * 2 + 2))
}

function validatePair([flag, value]) {
  if (!optionNames[flag]) throw new Error(`Unknown option: ${flag}`)
  if (!value || value.startsWith('--')) throw new Error(`${flag} requires a value`)
  if (!isAbsolute(value)) throw new Error(`${flag} must be an absolute path`)
  return [optionNames[flag], value]
}

export function parseFullSummaryOptions(args) {
  const entries = optionPairs(args).map(validatePair)
  const duplicate = entries.find(([name], index) => entries.findIndex(([candidate]) => candidate === name) !== index)
  if (duplicate) throw new Error(`${duplicate[0]} was provided more than once`)
  const options = Object.fromEntries(entries)
  for (const [flag, name] of Object.entries(optionNames)) {
    if (!options[name]) throw new Error(`${flag} is required`)
  }
  return options
}
