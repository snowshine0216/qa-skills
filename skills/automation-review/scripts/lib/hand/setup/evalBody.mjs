// Child process of hand-setup's body.mjs (SPEC-hand-check F1 shape (b)): imports one web-dossier
// constants module from a run-local copy of the spec sources saved at the failing commit and prints
// the custom-app body as the last line `HAND_SETUP_BODY <json>`. Started with no secret and a
// minimal env; stdin is { call: '<get…Body… export>', args } or { export: '<name>' }. Whatever the
// module itself prints comes before that line and is discarded by the parent.
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export const BODY_MARKER = 'HAND_SETUP_BODY '

// The module's own exported function of that name (body.mjs allows only get…Body… names).
const builderOf = (mod, name) => {
  if (!Object.hasOwn(mod, name) || typeof mod[name] !== 'function') throw new Error('the module exports no such body builder')
  return mod[name]
}

const main = async (file) => {
  const input = JSON.parse(readFileSync(0, 'utf8'))
  const mod = await import(pathToFileURL(file).href)
  const value = input.call !== undefined ? builderOf(mod, input.call)(input.args) : mod[input.export]
  if (value === null || typeof value !== 'object') throw new Error('the module gave no body object')
  process.stdout.write(`\n${BODY_MARKER}${JSON.stringify(value)}\n`)
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main(process.argv[2]).catch((error) => {
    process.stderr.write(`${String(error?.message ?? error).slice(0, 200)}\n`)
    process.exitCode = 1
  })
}
