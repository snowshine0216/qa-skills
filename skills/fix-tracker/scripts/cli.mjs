// skills/fix-tracker/scripts/cli.mjs
import { execSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { readFileSync } from 'node:fs'
import { mergeConfig, loadDotenv } from '../../../lib/env.mjs'
import { loadRegistry, addEntry, removeEntry } from './lib/registry.mjs'
import { runSweep } from './lib/sweep.mjs'
import { resolveFix } from './lib/resolve.mjs'
import { botPrEvents } from './lib/jira.mjs'
import * as github from './lib/github.mjs'
import * as jenkins from './lib/jenkins.mjs'
import { isMainModule } from '../../../lib/isMainModule.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))

function resolveRepoRoot() {
  return process.env.QA_SKILLS_REPO_ROOT
    ?? execSync(`git -C "${SCRIPT_DIR}" rev-parse --show-toplevel`, { encoding: 'utf8' }).trim()
}

function loadTopology() {
  // config/ is a sibling of scripts/ at the skill root, not under scripts/.
  return JSON.parse(readFileSync(join(SCRIPT_DIR, '..', 'config', 'topology.json'), 'utf8'))
}

function config() {
  const cfg = mergeConfig(process.env, loadDotenv())
  return {
    jql: cfg.FIX_TRACKER_JQL ?? '',
    port: Number(cfg.FIX_TRACKER_PORT ?? 8787),
    refreshSeconds: Number(cfg.FIX_TRACKER_REFRESH_SECONDS ?? 30),
    thresholds: {
      stallHours: Number(cfg.FIX_TRACKER_STALL_HOURS ?? 24),
      autoStallHours: Number(cfg.FIX_TRACKER_AUTO_STALL_HOURS ?? 6),
    },
    archiveDays: Number(cfg.FIX_TRACKER_ARCHIVE_DAYS ?? 3),
  }
}

// B4: [^/]+ excludes path separators but not `..` — a component of literally `..`
// still matches and flows into stateKey -> a filesystem path, so validate each
// component explicitly (same charset as paths.mjs::stateKey) and reject early with
// a clear error rather than letting an invalid URL silently become a traversal.
const SAFE_COMPONENT = /^[A-Za-z0-9._-]+$/
function parsePrUrl(url) {
  const m = url.match(/github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)/)
  if (!m) return null
  const [, owner, repo, numberStr] = m
  const number = Number(numberStr)
  const validComponent = (v) => SAFE_COMPONENT.test(v) && !v.includes('..')
  if (!validComponent(owner) || !validComponent(repo) || !Number.isInteger(number) || number <= 0) {
    throw new Error(`invalid PR url (owner/repo/number failed validation): ${url}`)
  }
  return { owner, repo, number }
}

function usage() {
  return [
    'Usage: cli.mjs <verb> [args]',
    '  sweep                       one collection pass -> snapshot.json',
    '  serve                       thin viewer (GET / , /api/snapshot , /api/fix/:key)',
    '  add <JIRA-KEY | PR-URL>     enqueue a tracked fix',
    '  remove <state-key>          drop a tracked fix',
    '  list                        print the registry',
    '  resolve <state-key>         print one fix JSON (no server)',
  ].join('\n')
}

async function main(argv) {
  const [verb, ...rest] = argv
  const repoRoot = resolveRepoRoot()
  const cfg = config()

  if (verb === 'sweep') {
    const snap = runSweep({ repoRoot, topology: loadTopology(), config: cfg,
      deps: { github, jenkins }, now: new Date().toISOString() })
    process.stdout.write(`swept ${snap.fixes.length} fix(es) at ${snap.generated_at}\n`)
    return 0
  }
  if (verb === 'serve') {
    const { startServer } = await import('./server.mjs')
    const server = startServer({ repoRoot, port: cfg.port, refreshSeconds: cfg.refreshSeconds,
      topology: loadTopology(), deps: { github, jenkins } })
    process.stdout.write(`fix-tracker viewer listening on :${cfg.port}\n`)
    // serve is long-running: keep the event loop alive until the server closes
    // or a termination signal arrives. Resolving here would let the main guard
    // process.exit() and kill the viewer before it serves a single request.
    await new Promise((resolve) => {
      const shutdown = () => server.close(() => resolve())
      process.on('SIGINT', shutdown)
      process.on('SIGTERM', shutdown)
      server.on('close', resolve)
    })
    return 0
  }
  if (verb === 'add') {
    const arg = rest[0]
    if (!arg) { process.stderr.write(`${usage()}\n`); return 2 }
    if (arg.startsWith('http')) {
      const pr = parsePrUrl(arg)
      if (!pr) { process.stderr.write('unparseable PR url\n'); return 2 }
      addEntry(repoRoot, { key: null, root_pr: pr, release_line: null, added_at: new Date().toISOString(), source: 'url' })
    } else {
      const events = botPrEvents(arg)
      const merged = events.filter((e) => e.action === 'merged' && e.repo.startsWith('mstr-modules'))
      for (const ev of merged) {
        const [owner, repo] = ev.repo.split('/')
        addEntry(repoRoot, { key: arg, root_pr: { owner, repo, number: ev.number }, release_line: ev.branch, added_at: new Date().toISOString(), source: 'add' })
      }
      if (merged.length === 0) {
        addEntry(repoRoot, { key: arg, root_pr: null, release_line: null, added_at: new Date().toISOString(), source: 'add' })
      }
    }
    process.stdout.write(`added ${arg}\n`)
    return 0
  }
  if (verb === 'remove') {
    if (!rest[0]) { process.stderr.write(`${usage()}\n`); return 2 }
    removeEntry(repoRoot, rest[0])
    process.stdout.write(`removed ${rest[0]}\n`)
    return 0
  }
  if (verb === 'list') {
    process.stdout.write(`${JSON.stringify(loadRegistry(repoRoot), null, 2)}\n`)
    return 0
  }
  if (verb === 'resolve') {
    const reg = loadRegistry(repoRoot)
    const entry = reg.entries.find((e) => e.root_pr && `${e.root_pr.owner}__${e.root_pr.repo}__${e.root_pr.number}` === rest[0])
    if (!entry) { process.stderr.write('no such fix\n'); return 2 }
    const fix = resolveFix({ rootPr: entry.root_pr, topology: loadTopology(), deps: { github, jenkins } })
    process.stdout.write(`${JSON.stringify(fix, null, 2)}\n`)
    return 0
  }
  process.stderr.write(`${usage()}\n`)
  return 2
}

if (isMainModule(import.meta.url)) {
  main(process.argv.slice(2))
    .then((code) => process.exit(code))
    .catch((err) => { process.stderr.write(`${err.message}\n`); process.exit(1) })
}
