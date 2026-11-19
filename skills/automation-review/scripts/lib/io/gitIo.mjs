// Test-repo git boundary (SPEC-wdio-jenkins-adapter L0.4). Read-only: cat-file, show,
// log; the one write is `fetch origin <branch> --depth 200`, at most once per io
// (one io per run). Never checkout, never touch the working tree.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const TIMEOUTS = Object.freeze({ 'cat-file': 15_000, show: 30_000, fetch: 180_000, log: 60_000 })
const MAX_BUFFER = 64 * 1024 * 1024
const FETCH_DEPTH = '200'

const SHA = /^[0-9a-f]{7,40}$/i
const BRANCH = /^[A-Za-z0-9_][\w./-]*$/

/** A repo-relative path: no leading slash or dash, no `..` segment, no NUL. */
export const isSafeRepoPath = (p) =>
  typeof p === 'string' && p !== '' && !/^[-/\\]/.test(p) && !p.includes('\0') && !p.split(/[\\/]/).includes('..')

const isSha = (s) => typeof s === 'string' && SHA.test(s)

const defaultRun = (args, options) => promisify(execFile)('git', args, options)

const firstLine = (error) => String(error.stderr ?? error.message ?? '').trim().split('\n')[0].slice(0, 200)

/** @param {{ repoPath: string, env?: object, run?: Function, onCall?: Function }} options */
export const createGitIo = ({ repoPath, env = process.env, run = defaultRun, onCall = () => {} }) => {
  const options = (verb) => ({ env: { ...env, GIT_TERMINAL_PROMPT: '0' }, timeout: TIMEOUTS[verb], maxBuffer: MAX_BUFFER, encoding: 'utf8' })
  const git = async (args) => {
    onCall(args)
    const { stdout } = await run(['-C', repoPath, ...args], options(args[0]))
    return stdout
  }
  let fetched = null // the one fetch of this run (I/O edge state, never shared)

  const hasCommit = async (sha) => {
    if (!isSha(sha)) return false
    return git(['cat-file', '-t', sha]).then((out) => out.trim() === 'commit', () => false)
  }

  const fetchBranch = (branch) => {
    if (typeof branch !== 'string' || !BRANCH.test(branch)) return Promise.resolve({ ok: false, error: `unsafe branch name ${JSON.stringify(branch)}` })
    fetched ??= git(['fetch', 'origin', branch, '--depth', FETCH_DEPTH]).then(
      () => ({ ok: true, error: null }),
      (error) => ({ ok: false, error: `git fetch failed: ${firstLine(error)}` }),
    )
    return fetched
  }

  const show = async (sha, path) => {
    if (!isSha(sha) || !isSafeRepoPath(path)) return null
    return git(['show', `${sha}:${path}`]).catch(() => null)
  }

  // null = unknown (refused input): never [] ("looked, nothing changed").
  const logPaths = async (from, to, paths) => {
    if (!isSha(from) || !isSha(to) || !Array.isArray(paths) || !paths.every(isSafeRepoPath)) return null
    const out = await git(['log', '--format=', '--name-only', `${from}..${to}`, '--', ...paths])
    return [...new Set(out.split('\n').map((l) => l.trim()).filter(Boolean))].sort()
  }

  return Object.freeze({ hasCommit, fetchBranch, show, logPaths })
}
