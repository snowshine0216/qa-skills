// The agent-launcher pin (ADR 0054, SPEC-scheduler "Headless sessions").
//
// CLAUDE.md ("Spawn Bridge"): dispatch is orchestrator-only and no code path shells out to an agent
// CLI to stand in for a subagent. ADR 0054 makes one narrow exception: the automation-review scheduler
// may start ONE top-level, non-interactive orchestrator session, from
// skills/automation-review/scripts/scheduled.sh and nowhere else. This test pins that: across the
// tracked executable files, an invocation (or a PATH probe) of the `claude` binary appears only in
// that script. noBridgeSelector.test.mjs, which bans the removed selector machinery, stays as it is.
//
// What counts (the patterns below), and why it is narrow enough not to flag the harmless uses:
//   - shell: `claude` in COMMAND position (line start, after ; & | ( { ` $( or after exec, command,
//     nohup, env, time, xargs, then, do, else, !) followed by an argument or the end of the command,
//     a comment that starts with such a command (`# claude -p …`), plus the PATH probes `command -v claude`, `which claude`, `type [-p] claude`. A probe counts
//     because auto-detecting a reachable binary is exactly what the removed selector did.
//     Paths (`.claude/agents`, `~/.claude/projects`), variables (CLAUDE_CODE_SESSION_ID) and words in
//     prose are not in command position, so they do not match.
//   - JavaScript / TypeScript: a child-process call whose command literal is claude:
//     spawn / spawnSync / exec / execSync / execFile / execFileSync / fork / execa('claude…'), the same
//     calls with an argv array starting with 'claude' (Bun.spawn(['claude', …])), or a $`claude …` template.
//     A bare array (new Set(['claude', 'codex'])) is a list of runtime names, not a call.
//     The runtime name literals ('claude' in receipts, usage readers, agent registries) are values,
//     not call arguments, so they do not match.
//   - Python: subprocess.run / Popen / call / check_call / check_output / os.system with claude first.
// Comments count too (as in noBridgeSelector): a commented-out call reads like a live one to the next
// person grepping, and a gate that cannot tell them apart gets disabled.
//
// Not scanned: markdown and other docs (they describe the launcher), node_modules, and test trees,
// which may name the binary to build a FAKE one on PATH or to prove it absent
// (tests/automation_review_scheduled.sh runs every case under `env -i` with a PATH it controls).
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
export const LAUNCHER = 'skills/automation-review/scripts/scheduled.sh'
const GIT_TIMEOUT_MS = 4000 // the measured bound of noBridgeSelector.test.mjs (a wedged git, never a slow one)

const SHELL_EXT = new Set(['.sh', '.bash', '.zsh', '.bats'])
const JS_EXT = new Set(['.mjs', '.js', '.cjs', '.ts', '.mts', '.cts'])
const PY_EXT = new Set(['.py'])
const TEST_PATH_RE = /(^|\/)(tests?|__tests__)\//
const SHEBANG = { shell: /^#!.*\b(ba|z)?sh\b/, js: /^#!.*\b(node|bun|deno)\b/, py: /^#!.*\bpython/ }

const SHELL_PATTERNS = [
  /(^|[;&|({`]|\$\(|\b(exec|command|nohup|env|time|xargs|then|do|else)\s+|!\s+)\s*claude(\s+\S|\s*$|\s*[;|&)`])/,
  /\b(command\s+-v|which|type(\s+-[pP])?)\s+claude\b/,
  /(^|\s)#\s*claude(\s+\S|\s*$)/,
]
const JS_PATTERNS = [
  /\b(spawn|spawnSync|exec|execSync|execFile|execFileSync|fork|execa|execaSync|execaCommand)\s*\(\s*(\[\s*)?['"`]claude\b/,
  /\$`\s*claude\b/,
]
const PY_PATTERNS = [/\b(subprocess\.(run|Popen|call|check_call|check_output)|os\.system)\s*\(\s*\[?\s*['"]claude\b/]

/** Pure: the language of a path (by extension, else by its shebang line), or null when not scanned. */
export const languageOf = (path, firstLine = '') => {
  const ext = extname(path)
  if (SHELL_EXT.has(ext)) return 'shell'
  if (JS_EXT.has(ext)) return 'js'
  if (PY_EXT.has(ext)) return 'py'
  if (ext !== '') return null
  return Object.keys(SHEBANG).find((k) => SHEBANG[k].test(firstLine)) ?? null
}

const PATTERNS = { shell: SHELL_PATTERNS, js: JS_PATTERNS, py: PY_PATTERNS }

/** Pure: `path:line: text` for every line of `contents` that invokes or probes the claude binary. */
export const launcherLines = (path, language, contents) =>
  contents.split('\n').flatMap((line, i) =>
    PATTERNS[language].some((re) => re.test(line)) ? [`${path}:${i + 1}: ${line.trim()}`] : [])

export const scannedPaths = (files) =>
  files.filter((p) => !p.startsWith('node_modules/') && !p.includes('/node_modules/') && !TEST_PATH_RE.test(p))

const trackedFiles = () =>
  execFileSync('git', ['ls-files', '-z'], { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, timeout: GIT_TIMEOUT_MS })
    .split('\0').filter(Boolean)

const readOrNull = (path) => {
  try {
    return readFileSync(join(REPO_ROOT, path), 'utf8')
  } catch {
    return null
  }
}

const scan = (paths) => paths.flatMap((path) => {
  const contents = readOrNull(path)
  if (contents === null) return []
  const language = languageOf(path, contents.slice(0, 200).split('\n')[0])
  return language ? launcherLines(path, language, contents) : []
})

describe('agent launcher pin (ADR 0054)', () => {
  const hits = scan(scannedPaths(trackedFiles()))

  it('the launcher itself starts the CLI (the pin is not vacuous)', () => {
    expect(hits.filter((h) => h.startsWith(`${LAUNCHER}:`)).length).toBeGreaterThan(0)
  })

  it('no other tracked script invokes or probes the claude binary', () => {
    expect(hits.filter((h) => !h.startsWith(`${LAUNCHER}:`))).toEqual([])
  })

  it.each([
    ['shell', 'claude -p "$prompt" --model x'],
    ['shell', '  out=$(claude -p hi)'],
    ['shell', 'exec claude --resume abc'],
    ['shell', 'foo && claude'],
    ['shell', 'if command -v claude >/dev/null; then'],
    ['shell', 'BIN=$(which claude)'],
    ['shell', '# claude -p "commented out"'],
    ['js', "spawnSync('claude', ['-p', prompt])"],
    ['js', 'execFile("claude", args, cb)'],
    ['js', "exec('claude -p hello')"],
    ['js', "Bun.spawn(['claude', '-p', task])"],
    ['js', 'await $`claude -p ${task}`'],
    ['py', "subprocess.run(['claude', '-p', task])"],
  ])('detects a %s invocation: %s', (language, line) => {
    expect(launcherLines('x', language, line)).toHaveLength(1)
  })

  it.each([
    ['shell', 'mkdir -p "$HOME/.claude/agents"'],
    ['shell', 'echo "$CLAUDE_CODE_SESSION_ID"'],
    ['shell', 'ln -s ../../skills/x .claude/skills/x'],
    ['shell', 'runtime=claude'],
    ['js', "Object.freeze({ runtime: 'claude', key: 'CLAUDE_CODE_SESSION_ID' })"],
    ['js', "readSession({ runtime: 'claude', roots: { claude: projectsRoot } })"],
    ['js', "if (!['codex', 'claude', 'copilot', 'grok'].includes(receipt.runtime)) return"],
    ['js', "const dir = join(home, '.claude', 'projects')"],
    ['js', "const READABLE_RUNTIMES = new Set(['claude', 'codex', 'grok'])"],
    ['shell', '# the claude binary is never detected here'],
  ])('ignores a harmless %s mention: %s', (language, line) => {
    expect(launcherLines('x', language, line)).toEqual([])
  })

  it('reads the language from the extension, else from the shebang; docs are not scanned', () => {
    expect(languageOf('a/b.sh')).toBe('shell')
    expect(languageOf('bin/tool', '#!/usr/bin/env bash')).toBe('shell')
    expect(languageOf('bin/tool', '#!/usr/bin/env node')).toBe('js')
    expect(languageOf('docs/x.md')).toBeNull()
    expect(scannedPaths(['tests/fake.sh', 'skills/a/scripts/test/x.mjs', 'skills/a/run.sh'])).toEqual(['skills/a/run.sh'])
  })
})
