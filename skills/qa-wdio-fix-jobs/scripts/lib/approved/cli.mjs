// The CLI boundary of the approved-draft verbs (ADR 0055): parse, run, print one JSON line, exit
// 0 ok · 1 usage · 3 refused / not ready (the body says why).
import { realpathSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const invokedPath = () => {
  try {
    return realpathSync(resolve(process.argv[1]))
  } catch {
    return resolve(process.argv[1])
  }
}

export const isMain = (moduleUrl) => Boolean(process.argv[1]) && fileURLToPath(moduleUrl) === invokedPath()

/** Runs `command(parse(argv))` and prints its body; body.ok decides 0 / 3. */
export const runCli = async (parse, command) => {
  let options
  try {
    options = parse(process.argv.slice(2))
  } catch (error) {
    process.stderr.write(`${error.message}\n`)
    process.exitCode = 1
    return
  }
  const body = await command(options)
  process.stdout.write(`${JSON.stringify(body)}\n`)
  process.exitCode = body.ok ? 0 : 3
}
