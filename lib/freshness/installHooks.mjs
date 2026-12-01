// CLI: install the qa-skills freshness hook into the user-level hook config of
// Claude Code, Codex and Copilot. Called by `setup`; idempotent.
//
//   node lib/freshness/installHooks.mjs --root <install-root> [--home <dir>] [--only claude,codex,copilot]
//
// Exit 0 when every requested runtime was written, 1 when any file was left
// alone (unparseable JSON is never overwritten).

import { readFileSync, existsSync, realpathSync, statSync, chmodSync } from 'node:fs'
import { join } from 'node:path'
import { homedir, tmpdir } from 'node:os'
import { writeJsonAtomicSync } from '../json-io.mjs'
import { isMainModule } from '../isMainModule.mjs'
import { mergeHooks } from './hookConfig.mjs'

const TARGETS = {
  claude: (home) => join(home, '.claude', 'settings.json'),
  codex: (home) => join(home, '.codex', 'hooks.json'),
  copilot: (home) => join(home, '.copilot', 'hooks', 'qa-skills.json'),
}

export const parseArgs = (argv) => {
  const get = (flag) => {
    const i = argv.indexOf(flag)
    return i >= 0 ? argv[i + 1] : undefined
  }
  const only = get('--only')
  return {
    root: get('--root'),
    home: get('--home') ?? homedir(),
    runtimes: only ? only.split(',').map((s) => s.trim()) : Object.keys(TARGETS),
  }
}

// Claude Code is always configured (setup links skills into ~/.claude). Codex and
// Copilot are configured only when their home dir exists, so setup never creates
// ~/.codex or ~/.copilot for a user who does not run them.
const RUNTIME_HOME = { codex: '.codex', copilot: '.copilot' }
const isPresent = (runtime, home) => !RUNTIME_HOME[runtime] || existsSync(join(home, RUNTIME_HOME[runtime]))

// The user-level hook must outlive this checkout. A managed agent worktree or a
// temp clone is deleted later, which would leave every session running a missing
// script; refuse those roots so the hook keeps pointing at the real install.
const UNSTABLE_ROOT = /\/\.(claude|codex|grok)\/worktrees\//
const canonical = (p) => { try { return realpathSync(p) } catch { return p } }
export const isStableRoot = (root) =>
  !UNSTABLE_ROOT.test(root) && ![tmpdir(), canonical(tmpdir()), '/tmp', '/private/tmp']
    .some((t) => root === t || root.startsWith(`${t}/`))

// Write through a symlink (dotfile managers) and keep the file's mode.
const resolveTarget = (path) => (existsSync(path) ? realpathSync(path) : path)
const modeOf = (path) => (existsSync(path) ? statSync(path).mode & 0o777 : null)

const readConfig = (path) => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {})

const installOne = (runtime, { root, home }) => {
  const path = TARGETS[runtime]?.(home)
  if (!path) return { runtime, ok: false, message: `unknown runtime ${runtime}` }
  try {
    const target = resolveTarget(path)
    const mode = modeOf(target)
    writeJsonAtomicSync(target, mergeHooks(readConfig(target), root, runtime))
    if (mode !== null) chmodSync(target, mode)
    return { runtime, ok: true, message: path }
  } catch (error) {
    return { runtime, ok: false, message: `${path}: ${error.message} (left unchanged)` }
  }
}

export const main = (argv) => {
  const opts = parseArgs(argv)
  if (!opts.root) {
    console.error('usage: installHooks.mjs --root <install-root> [--home <dir>] [--only a,b]')
    return 1
  }
  if (!isStableRoot(opts.root)) {
    console.error(`  [WARN] ${opts.root} is not a stable install (agent worktree or temp dir); freshness hooks not changed.`)
    return 1
  }
  const explicit = argv.includes('--only')
  const wanted = opts.runtimes.filter((r) => explicit || isPresent(r, opts.home))
  const results = wanted.map((r) => installOne(r, opts))
  results.forEach(({ runtime, ok, message }) =>
    (ok ? console.log : console.error)(`  [${ok ? 'OK' : 'WARN'}] ${runtime} hook: ${message}`))
  return results.every((r) => r.ok) ? 0 : 1
}

if (isMainModule(import.meta.url)) process.exitCode = main(process.argv.slice(2))
