#!/usr/bin/env node
// Project hook (PreToolUse, Bash): route `gh pr merge` through `qa-skills merge`,
// so every merge into main also cuts the release its CHANGELOG entry calls for
// (lib/release/cutRelease.mjs). A raw merge would skip the version bump.
//
// Exit 2 + stderr blocks the command and tells the agent what to run instead.
// A merge that must not release is let through when the command is prefixed
// `QA_SKILLS_ALLOW_RAW_MERGE=1 gh pr merge ...` (or the hook's own env sets it).
// Never blocks on its own parse failure.

import { fileURLToPath } from 'node:url'

// `gh pr merge` as a command word (start, or after ; & | && || ( or a path to gh),
// not inside an echo'd string. Returns the PR number, "" when none is given, or null.
const MERGE = /(?:^|[;&|(]\s*|\s)(?:\S*\/)?gh\s+pr\s+merge\b([^;&|]*)/

// Heredoc bodies are data (docs, scripts piped to an interpreter), not commands.
const stripHeredocs = (command) =>
  command.replace(/<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?\n\s*\2\s*(?=\n|$)/g, '')

export const mergedPr = (command) => {
  if (typeof command !== 'string') return null
  const unquoted = stripHeredocs(command).replace(/(["'])(?:\\.|(?!\1).)*\1/g, '')
  const m = MERGE.exec(unquoted)
  if (!m) return null
  const num = m[1].match(/(?:^|\s)#?(\d+)(?=\s|$)/)
  return num ? num[1] : ''
}

export const decide = (payload) => {
  if (payload?.tool_name !== 'Bash') return { deny: false }
  const command = payload?.tool_input?.command
  const pr = mergedPr(command)
  if (pr === null) return { deny: false }
  if (/(?:^|[;&|]\s*)QA_SKILLS_ALLOW_RAW_MERGE=1\s/.test(command)) return { deny: false }
  const target = pr || '<pr-number>'
  return {
    deny: true,
    reason: [
      `Use \`qa-skills merge ${target}\` instead of \`gh pr merge\` in qa-skills.`,
      'It merges the PR and then releases: it bumps VERSION from the CHANGELOG "## Unreleased" section',
      '(Breaking → major, Added/Changed/Removed → minor, else patch), tags it and creates the GitHub release.',
      `Preview with \`qa-skills merge ${target} --dry-run\`. To merge without releasing, prefix QA_SKILLS_ALLOW_RAW_MERGE=1.`,
    ].join('\n'),
  }
}

const readStdin = async () => {
  const chunks = []
  for await (const chunk of process.stdin) chunks.push(chunk)
  return Buffer.concat(chunks).toString('utf8')
}

const main = async () => {
  if (process.env.QA_SKILLS_ALLOW_RAW_MERGE === '1') return 0
  let payload
  try {
    payload = JSON.parse(await readStdin())
  } catch {
    return 0
  }
  const { deny, reason } = decide(payload)
  if (!deny) return 0
  process.stderr.write(`${reason}\n`)
  return 2
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().then((code) => process.exit(code))
}
