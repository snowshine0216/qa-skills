import { readFileSync } from 'node:fs'

export function readInput(path) {
  try { return JSON.parse(readFileSync(path, 'utf8')) }
  catch (error) { throw new Error(error instanceof SyntaxError ? 'INVALID_CONTRACT' : 'INPUT_UNAVAILABLE') }
}
