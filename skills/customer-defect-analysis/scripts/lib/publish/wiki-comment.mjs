import { readFileSync } from 'node:fs'
import { basename, dirname } from 'node:path'
import { isMainModule } from '../../../../../lib/isMainModule.mjs'

const UNSAFE_NAME_CHARS = /[;|!\n\r]/g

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

function sanitizeNamePart(part) {
  return String(part ?? '').replace(UNSAFE_NAME_CHARS, '-')
}

function prefixedAttachmentName(file) {
  const parentDir = sanitizeNamePart(basename(dirname(file)))
  const fileName = sanitizeNamePart(basename(file))
  return `${parentDir}-${fileName}`
}

function hasDuplicateBasenames(files) {
  const bases = files.map((file) => basename(file))
  return new Set(bases).size !== bases.length
}

function nextUniqueName({ name, used }) {
  if (!used.has(name)) return name
  const suffixed = (index) => `${name}-${index}`
  let index = 2
  while (used.has(suffixed(index))) index += 1
  return suffixed(index)
}

function disambiguateNames(names) {
  return names.reduce((acc, name) => {
    const unique = nextUniqueName({ name, used: acc.used })
    return {
      names: [...acc.names, unique],
      used: new Set([...acc.used, unique]),
    }
  }, { names: [], used: new Set() }).names
}

export function uniqueAttachmentNames({ files } = {}) {
  const paths = Array.isArray(files) ? files : []
  const resolved = hasDuplicateBasenames(paths)
    ? paths.map(prefixedAttachmentName)
    : paths.map((file) => basename(file))
  return disambiguateNames(resolved)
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

function printAttachmentNames(files) {
  const names = uniqueAttachmentNames({ files })
  if (names.length === 0) return
  process.stdout.write(`${names.join('\n')}\n`)
}

function main(argv) {
  if (argv[0] === 'names') {
    printAttachmentNames(parseArgs(argv.slice(1)).files)
    return
  }
  const { title, findingsPath, files } = parseArgs(argv)
  const findingsMarkdown = readFileSync(findingsPath, 'utf8')
  process.stdout.write(buildWikiComment({
    title,
    findingsMarkdown,
    attachmentFilenames: uniqueAttachmentNames({ files }),
  }))
}

if (isMainModule(import.meta.url)) {
  main(process.argv.slice(2))
}
