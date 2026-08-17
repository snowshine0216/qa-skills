import { readFileSync } from 'node:fs'
import { basename } from 'node:path'
import { isMainModule } from '../../../../../lib/isMainModule.mjs'

function convertLine(line) {
  const heading =
    line.startsWith('### ') ? `h4. ${line.slice(4)}`
      : line.startsWith('## ') ? `h3. ${line.slice(3)}`
        : line.startsWith('# ') ? `h2. ${line.slice(2)}`
          : line
  return heading
    .replace(/\*\*(.+?)\*\*/g, '*$1*')
    .replace(/`([^`]+)`/g, '{{$1}}')
}

function convertMarkdown(markdown) {
  return String(markdown ?? '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map(convertLine)
    .join('\n')
}

function thumbnailLine(filename) {
  return `!${filename}|thumbnail!`
}

export function buildWikiComment({ title, findingsMarkdown, attachmentFilenames = [] } = {}) {
  const heading = `h2. ${title}`
  const findings = convertMarkdown(findingsMarkdown)
  const thumbnails = attachmentFilenames.map(thumbnailLine)
  const blocks = [heading, findings]
  if (thumbnails.length > 0) {
    blocks.push(thumbnails.join('\n'))
  }
  return blocks.join('\n\n')
}

function parseArgs(argv) {
  let title = ''
  let findingsPath = ''
  const files = []
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    const next = argv[i + 1] ?? ''
    if (arg === '--title') {
      title = next
      i += 1
    } else if (arg === '--findings') {
      findingsPath = next
      i += 1
    } else if (arg === '--file') {
      files.push(next)
      i += 1
    }
  }
  return { title, findingsPath, files }
}

function main(argv) {
  const { title, findingsPath, files } = parseArgs(argv)
  const findingsMarkdown = readFileSync(findingsPath, 'utf8')
  process.stdout.write(buildWikiComment({
    title,
    findingsMarkdown,
    attachmentFilenames: files.map((file) => basename(file)),
  }))
}

if (isMainModule(import.meta.url)) {
  main(process.argv.slice(2))
}
