import { readFileSync, writeFileSync } from 'node:fs'
import { isMainModule } from '../../../lib/isMainModule.mjs'
import { markdownToAdf } from '../../../lib/jira/adf.mjs'

const USAGE = 'Usage: build-adf.sh <input.md> [output.json]'

/** Convert a markdown file ("-" = stdin) to an ADF doc; write it to argv[1] or stdout. */
export function main(argv = process.argv.slice(2)) {
  if (argv.length < 1 || argv.length > 2) {
    process.stderr.write(`${USAGE}\n`)
    return 1
  }
  try {
    const markdown = argv[0] === '-' ? readFileSync(0, 'utf8') : readFileSync(argv[0], 'utf8')
    const body = `${JSON.stringify(markdownToAdf(markdown), null, 2)}\n`
    if (argv[1]) writeFileSync(argv[1], body)
    else process.stdout.write(body)
    return 0
  } catch (error) {
    process.stderr.write(`${error.message}\n`)
    return 1
  }
}

if (isMainModule(import.meta.url)) {
  const code = main()
  if (code !== 0) process.exit(code)
  process.exitCode = 0
}
