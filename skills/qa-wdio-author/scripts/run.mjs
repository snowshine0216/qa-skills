import { isMainModule } from '../../../lib/isMainModule.mjs'
import { runSkill } from './lib/pipeline/runDriver.mjs'
import { stampSession } from './lib/pipeline/sessionStamp.mjs'

export { runSkill }

const write = (stream, text) => {
  if (text) stream.write(text.endsWith('\n') ? text : `${text}\n`)
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  const stamp = (runDir, phase) => stampSession({ runDir, phase, env })
  const result = await runSkill({ argv, env, stamp })
  write(process.stdout, result.stdout)
  write(process.stderr, result.stderr)
  if (result.haltText && result.haltText !== result.stderr) write(process.stderr, result.haltText)
  return result.exitCode
}

if (isMainModule(import.meta.url)) {
  main().then((code) => {
    process.exit(code)
  }).catch((error) => {
    process.stderr.write(`${error?.stack || error}\n`)
    process.exit(1)
  })
}
