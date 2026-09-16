import { readFileSync, writeFileSync } from 'node:fs'
import { isMainModule } from '../../../lib/isMainModule.mjs'
import { buildEvidenceCommentHtml } from './lib/comment/evidence.mjs'

const USAGE = 'Usage: build-comment-payload.sh <input.json> [output.html]'

export function main(argv = process.argv.slice(2)) {
  if (argv.length < 1 || argv.length > 2) {
    process.stderr.write(`${USAGE}\n`)
    return 1
  }
  try {
    const raw = argv[0] === '-' ? readFileSync(0, 'utf8') : readFileSync(argv[0], 'utf8')
    const html = buildEvidenceCommentHtml(JSON.parse(raw))
    const body = html.endsWith('\n') ? html : `${html}\n`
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
