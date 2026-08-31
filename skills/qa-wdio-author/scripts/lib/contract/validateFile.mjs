import { readFileSync } from 'node:fs'
import { isMainModule } from '../../../../../lib/isMainModule.mjs'
import { validateContract } from './validate.mjs'

export const USAGE = 'Usage: node skills/qa-wdio-author/scripts/lib/contract/validateFile.mjs <contract.json>'

function readContract(path) {
  return JSON.parse(readFileSync(path, 'utf8'))
}

export function runValidateFile(argv = [], io = console) {
  const path = argv[0]
  if (typeof path !== 'string' || path.trim() === '') {
    io.error(USAGE)
    return 2
  }
  let contract
  try {
    contract = readContract(path)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    io.error(message)
    return 1
  }
  const result = validateContract(contract)
  if (result.ok) {
    io.log('ok')
    return 0
  }
  for (const error of result.errors) io.error(error)
  return 1
}

if (isMainModule(import.meta.url)) {
  process.exitCode = runValidateFile(process.argv.slice(2))
}
