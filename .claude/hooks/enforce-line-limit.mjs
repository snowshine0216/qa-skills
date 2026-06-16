#!/usr/bin/env node
// Project hook: enforce a hard line-count ceiling on strategy-test domain-skills
// knowledge files. The soft split guideline is 200 lines (see the domain-skills
// split convention); this hook is the hard ceiling that must never be exceeded.
//
// Wired as a PostToolUse hook on Write|Edit|MultiEdit. It reads the resulting
// file from disk and, if a guarded knowledge file exceeds the limit, exits 2 so
// Claude Code surfaces the violation and the author splits the file into a
// sub-folder (parent stays as the entry point; deeper topics get promoted).
//
// Pure logic (countLines / isGuardedPath / evaluate) is separated from I/O so it
// can be unit-tested without spawning a process.

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const DEFAULT_LIMIT = 250
export const GUARDED_PREFIX = 'skills/strategy-test/domain-skills/'

// Visible-line count (matches `wc -l` for newline-terminated files).
export const countLines = (content) => {
  if (!content) return 0
  const segments = content.split('\n')
  return content.endsWith('\n') ? segments.length - 1 : segments.length
}

// A path is guarded when it is a Markdown file anywhere under the domain-skills
// tree. Matched as a forward-slash substring so it works for absolute paths.
export const isGuardedPath = (filePath) => {
  if (typeof filePath !== 'string' || filePath.length === 0) return false
  const normalized = filePath.replace(/\\/g, '/')
  return normalized.endsWith('.md') && normalized.includes(GUARDED_PREFIX)
}

const relForMessage = (filePath) => {
  const normalized = filePath.replace(/\\/g, '/')
  const idx = normalized.indexOf(GUARDED_PREFIX)
  return idx === -1 ? normalized : normalized.slice(idx)
}

export const evaluate = ({ filePath, content, limit = DEFAULT_LIMIT }) => {
  if (!isGuardedPath(filePath)) {
    return { applicable: false, ok: true, lineCount: 0, limit, relPath: filePath }
  }
  const lineCount = countLines(content)
  return { applicable: true, ok: lineCount <= limit, lineCount, limit, relPath: relForMessage(filePath) }
}

export const formatViolation = ({ relPath, lineCount, limit }) =>
  [
    `❌ domain-skills line-limit: ${relPath} has ${lineCount} lines (hard limit ${limit}).`,
    `Split it per the domain-skills convention: keep the parent file as the entry point and`,
    `promote deeper topics into a sibling sub-folder indexed by a README. Move pure`,
    `product-behavior facts to knowledge/domain/ (strategy-knowledge); keep operational`,
    `browser-driving recipes here.`,
  ].join('\n')

const readLimit = () => {
  const raw = process.env.QA_DOMAIN_SKILLS_MAX_LINES
  const parsed = Number.parseInt(raw ?? '', 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_LIMIT
}

const readStdin = async () => {
  const chunks = []
  for await (const chunk of process.stdin) chunks.push(chunk)
  return Buffer.concat(chunks).toString('utf8')
}

const main = async () => {
  let payload
  try {
    payload = JSON.parse(await readStdin())
  } catch {
    return 0 // never block on our own parse failure
  }

  const filePath = payload?.tool_input?.file_path
  if (!isGuardedPath(filePath)) return 0

  let content
  try {
    content = readFileSync(filePath, 'utf8')
  } catch {
    return 0 // file gone / unreadable — nothing to verify
  }

  const result = evaluate({ filePath, content, limit: readLimit() })
  if (result.ok) return 0

  process.stderr.write(formatViolation(result) + '\n')
  return 2
}

// Run only when executed directly (not when imported by tests).
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main()
    .then((code) => process.exit(code))
    .catch(() => process.exit(0))
}
