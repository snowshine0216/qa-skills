// Real temp-dir fixtures for the migrate integration tests.
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative } from 'node:path'

export const T0 = Date.UTC(2026, 10, 21, 4, 7, 30)

export const writeAt = (path, content, mtimeMs = T0) => {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, content)
  utimesSync(path, new Date(mtimeMs), new Date(mtimeMs))
}

// main checkout with one worktree, plus a home with ~/Work/qa-runs.
export const makeWorld = () => {
  const base = mkdtempSync(join(tmpdir(), 'dv-migrate-'))
  const mainRoot = join(base, 'main')
  const wt = join(mainRoot, '.claude', 'worktrees', 'wt1')
  const home = join(base, 'home')
  const qaRunsRoot = join(home, 'Work', 'qa-runs')
  writeAt(join(mainRoot, 'output/rtt-verify/BCIN-1/20261118T0101Z-claude/results.md'), '# main run')
  writeAt(join(mainRoot, 'output/rtt-verify/BCIN-1/20261118T0101Z-claude/receipts/s.json'), '{"skill":"rtt-verify"}')
  writeAt(join(qaRunsRoot, 'BCVE-11754/results.md'), '# qa run', T0)
  writeAt(join(qaRunsRoot, 'BCVE-11754/tc-01.png'), 'png-bytes', T0 + 60_000)
  writeAt(join(qaRunsRoot, '20261121-grok/keep.md'), 'not mine')
  writeAt(join(wt, 'output/rtt-verify/BCVE-11754/20261121T0522Z-jira-bot/receipts/evidence.json'), '{"e":1}')
  writeAt(join(wt, 'output/rtt-verify/BCIN-9/20261119T0000Z-codex/results.md'), '# wt run')
  return { base, mainRoot, wt, home, qaRunsRoot, rtt: (root) => join(root, 'output', 'rtt-verify') }
}

// Every file under dir -> its content and mtime, for "nothing changed" assertions.
export const listing = (dir) => {
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => {
    const p = join(d, e.name)
    if (e.isDirectory()) return [[relative(dir, p) + '/', ''], ...walk(p)]
    return [[relative(dir, p), `${readFileSync(p, 'utf8')}@${statSync(p).mtimeMs}`]]
  })
  return Object.fromEntries(walk(dir))
}
