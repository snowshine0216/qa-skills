import { readFileSync } from 'node:fs'
import { isAbsolute } from 'node:path'
import { isMainModule } from '../../../../../lib/isMainModule.mjs'

function stripSlash(url) {
  return String(url ?? '').replace(/\/+$/, '')
}

export function attachmentUrl(baseUrl, issueKey) {
  return `${stripSlash(baseUrl)}/rest/api/3/issue/${issueKey}/attachments`
}

export function commentUrl(baseUrl, issueKey) {
  return `${stripSlash(baseUrl)}/rest/api/2/issue/${issueKey}/comment`
}

export function commentPayload(wikiBody) {
  return { body: wikiBody }
}

function isUnsafeFilename(name) {
  return !name || name.includes('..') || isAbsolute(name) || /[;|!\n\r]/.test(name)
}

export function assertSafeFilenames(names) {
  for (const name of names) {
    if (isUnsafeFilename(name)) {
      throw new Error(`Unsafe filename: ${name}`)
    }
  }
}

function main(argv) {
  const [cmd, ...rest] = argv
  if (cmd === 'attachment-url') {
    process.stdout.write(`${attachmentUrl(rest[0], rest[1])}\n`)
    return
  }
  if (cmd === 'comment-url') {
    process.stdout.write(`${commentUrl(rest[0], rest[1])}\n`)
    return
  }
  if (cmd === 'check') {
    assertSafeFilenames(rest)
    return
  }
  if (cmd === 'payload') {
    const wiki = readFileSync(rest[0], 'utf8')
    process.stdout.write(JSON.stringify(commentPayload(wiki)))
    return
  }
  throw new Error(`Unknown command: ${cmd ?? ''}`)
}

if (isMainModule(import.meta.url)) {
  main(process.argv.slice(2))
}
