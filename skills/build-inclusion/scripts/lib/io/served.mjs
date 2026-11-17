// I/O edge: GET a file the Library server serves (curl gets the slot proxy via env).
import { servedFileCommand, parseCurlOutput } from '../commands.mjs'
import { firstLine } from './runner.mjs'

export function fetchServed(url, proxy, run, baseEnv = process.env) {
  const result = run(servedFileCommand(url, proxy, baseEnv))
  if (result.status !== 0) {
    throw new Error(`curl ${url} failed (exit ${result.status}): ${firstLine(result.stderr || result.error)}`)
  }
  return parseCurlOutput(result.stdout)
}
