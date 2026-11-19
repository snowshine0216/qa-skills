import { isMainModule } from '../../../lib/isMainModule.mjs'
import { runSkill } from './lib/pipeline/runDriver.mjs'
import { stampSession } from './lib/pipeline/sessionStamp.mjs'
import { recordPr } from './lib/pr/recordPr.mjs'

export { runSkill }

const write = (stream, text) => {
  if (text) stream.write(text.endsWith('\n') ? text : `${text}\n`)
}

// `record-pr` records a PR opened outside the pr stage (lib/pr/recordPr.mjs); anything else is a run.
const runVerb = (argv, env, stamp) => (argv[0] === 'record-pr' ? recordPr({ argv: argv.slice(1), env }) : runSkill({ argv, env, stamp }))

export async function main(argv = process.argv.slice(2), env = process.env) {
  const stamp = (runDir, phase) => stampSession({ runDir, phase, env })
  const result = await runVerb(argv, env, stamp)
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
