// Child process of hand-setup's body.mjs (SPEC-hand-check F1 shape (b)): imports one web-dossier
// constants module from a run-local copy of the spec sources saved at the failing commit and prints
// the custom-app body as the last line `HAND_SETUP_BODY <json>`. Started with no secret and a
// minimal env; stdin is { call: 'getCustomAppBody', args } or { export: '<name>' }. Whatever the
// module itself prints comes before that line and is discarded by the parent.
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export const BODY_MARKER = 'HAND_SETUP_BODY '

const main = async (file) => {
  const input = JSON.parse(readFileSync(0, 'utf8'))
  const mod = await import(pathToFileURL(file).href)
  const value = input.call === 'getCustomAppBody' ? mod.getCustomAppBody(input.args) : mod[input.export]
  if (value === null || typeof value !== 'object') throw new Error('the module gave no body object')
  process.stdout.write(`\n${BODY_MARKER}${JSON.stringify(value)}\n`)
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main(process.argv[2]).catch((error) => {
    process.stderr.write(`${String(error?.message ?? error).slice(0, 200)}\n`)
    process.exitCode = 1
  })
}
