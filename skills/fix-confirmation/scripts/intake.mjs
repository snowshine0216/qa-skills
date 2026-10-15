import { runIntakeCli } from './lib/domains/intake/cli.mjs'

const result = await runIntakeCli(process.argv.slice(2))
process.stdout.write(JSON.stringify(result) + '\n')
process.exitCode = result.exitCode
