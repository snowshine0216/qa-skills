// Fail the build if a production writer mints output/<skill>/ from
// git --show-toplevel, SKILL_ROOT/../.., or import.meta.url. Durable
// output belongs under resolveMainRepoRoot / qa_skills_main_repo_root
// (or an explicit fixture override). CODE_ROOT may still be this checkout.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const SELF = 'lib/tests/noWorktreeLocalOutputRoot.test.mjs'
const SCANNED_EXTENSIONS = ['.mjs', '.js', '.sh']
const TEST_PATH_RE = /(^|\/)(tests?|__tests__)\//
const BENCHMARK_TEST_RE = /\/benchmarks\/[^/]+\/test\//
const FROZEN_EVIDENCE_RE = /\/frozen-inputs\//
const ROOT_ASSIGN = /(?:REPO_ROOT|repoRoot|repo_root|DEFAULT_REPO_ROOT)\s*=/
const GIT_TIMEOUT_MS = 4000

export const ALLOWLIST = Object.freeze([
  {
    path: 'skills/customer-defect-triage/scripts/lib/runtime/canonicalRoot.mjs',
    why: 'CDT keeps its host-absolute production root; this plan does not fold it into the shared resolver.',
  },
  {
    path: 'lib/env.mjs',
    why: 'show-toplevel is a last-resort fallback for .env loading, not a durable output-root assignment.',
  },
  {
    path: 'skills/confluence/scripts/run-confluence-publish.sh',
    why: 'Resolves CODE for lib/confluence/markdown.mjs; does not mint output/<skill>/.',
  },
  {
    path: 'skills/customer-defect-analysis/scripts/lib/publish/attach-and-comment.sh',
    why: 'Resolves CODE for jira-cli helpers; durable CDA output is resolved in run.sh.',
  },
  {
    path: 'skills/qa-browser-test/scripts/lib/browser-session/credentialsSource.mjs',
    why: 'show-toplevel locates credential files in the current checkout, not output/.',
  },
  {
    path: 'skills/strategy-object-inventory/scripts/cli.mjs',
    why: 'repoRoot is the object-inventory store; it does not write output/<skill>/.',
  },
  {
    path: 'skills/strategy-object-inventory/scripts/migrate-v1-to-v2.mjs',
    why: 'Inventory migration; QA_SKILLS_REPO_ROOT is the store root, not output/.',
  },
  {
    path: 'skills/strategy-knowledge/scripts/run.sh',
    why: 'REPO_ROOT is CODE + knowledge/; ingest output is resolved in cmd-scan/cmd-collect.',
  },
  {
    path: 'skills/qa-plan-orchestrator/scripts/lib/objectsManifestEmitter.mjs',
    why: 'show-toplevel locates the object inventory for classifier reuse, not output/.',
  },
  {
    path: 'skills/qa-plan-orchestrator/benchmarks/plan-quality/lib/campaign/productionQpoRuntime.mjs',
    why: 'Runs show-toplevel to verify an existing root; it does not assign the output root.',
  },
  {
    path: 'skills/qa-plan-orchestrator/benchmarks/knowledge-corpus/lib/evaluationPromotionApplyIo.mjs',
    why: 'Inspects git identity of a candidate checkout; it does not assign the output root.',
  },
  {
    path: 'skills/single-defects-analysis/scripts/phase5.sh',
    why: 'SKILL_ROOT climb copies into workspace-reporter/, not output/. feishu-send is CODE.',
  },
  {
    path: 'skills/defects-analysis/scripts/check_runtime_env.mjs',
    why: 'Module-location climb is CODE for jira-cli; it does not mint output/.',
  },
])

const ALLOWED_PATHS = new Set(ALLOWLIST.map(entry => entry.path))

function trackedFiles() {
  return execFileSync('git', ['ls-files', '-z'],
    { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, timeout: GIT_TIMEOUT_MS })
    .split('\0')
    .filter(Boolean)
}

export function scannedPaths(files) {
  return files.filter((path) =>
    (path.startsWith('skills/') || path.startsWith('lib/')) &&
    SCANNED_EXTENSIONS.some((ext) => path.endsWith(ext)) &&
    !TEST_PATH_RE.test(path) &&
    !BENCHMARK_TEST_RE.test(path) &&
    !FROZEN_EVIDENCE_RE.test(path) &&
    path !== SELF &&
    !ALLOWED_PATHS.has(path)
  )
}

function assignedRootNames(line) {
  return ['REPO_ROOT', 'repoRoot', 'repo_root', 'DEFAULT_REPO_ROOT']
    .filter((name) => new RegExp(`(?:^|\\W)${name}\\s*=`).test(line))
}

function usesAsOutputRoot(contents, name) {
  return new RegExp(`\\$\\{?${name}\\}?/output/`).test(contents)
    || new RegExp(`(?:join|resolve)\\(\\s*${name}\\s*,\\s*['"]output['"]`).test(contents)
}

function isForbiddenAssignment(line) {
  if (!ROOT_ASSIGN.test(line)) return false
  if (/CODE_ROOT\s*=/.test(line)) return false
  if (/qa_skills_main_repo_root|resolveMainRepoRoot|QA_SKILLS_MAIN_ROOT/.test(line)) return false
  const fromGit = /rev-parse/.test(line) && /--show-toplevel/.test(line)
  const fromClimb = /SKILL_ROOT/.test(line) && /\.\.\/\.\./.test(line)
  const fromUrl = /new URL\(\s*['"]\.\.['"]\s*,\s*import\.meta\.url\s*\)/.test(line)
  const fromModule = /(?:resolve|join)\([^)]*(?:SCRIPT_DIR|SKILL_DIR|__dirname|import\.meta\.url)/.test(line)
    && /\.\./.test(line)
  return fromGit || fromClimb || fromUrl || fromModule
}

export function offendingLines(path, contents) {
  const lines = contents.split('\n')
  const offences = []
  for (const [index, line] of lines.entries()) {
    const trimmed = line.trim()
    if (trimmed.startsWith('#') || trimmed.startsWith('//')) continue
    if (/join\([^)]*(?:SKILL_DIR|__dirname)[^)]*['"]output['"]/.test(line)) {
      offences.push(`${path}:${index + 1}: module-location output join — ${trimmed}`)
      continue
    }
    if (/new URL\(\s*['"]\.\.['"]\s*,\s*import\.meta\.url\s*\)/.test(line) && /output/.test(contents)) {
      offences.push(`${path}:${index + 1}: import.meta.url used as output root — ${trimmed}`)
      continue
    }
    if (!isForbiddenAssignment(line)) continue
    const names = assignedRootNames(line)
    if (names.some((name) => usesAsOutputRoot(contents, name))) {
      offences.push(`${path}:${index + 1}: worktree-local output root — ${trimmed}`)
    }
  }
  return offences
}

describe('worktree-local output-root gate', () => {
  const paths = scannedPaths(trackedFiles())

  it('scans a non-trivial slice of production skills/ and lib/', () => {
    expect(paths.length).toBeGreaterThan(100)
  })

  it('finds no production writer that mints output/ from git-toplevel or module location', () => {
    const offences = paths.flatMap((path) => {
      let contents
      try {
        contents = readFileSync(join(REPO_ROOT, path), 'utf8')
      } catch {
        return []
      }
      return offendingLines(path, contents)
    })
    expect(offences).toEqual([])
  })

  it('names every allowlist entry and requires a why', () => {
    expect(ALLOWLIST.every(entry => entry.path && entry.why)).toBe(true)
    expect(ALLOWLIST.some(entry => entry.path.endsWith('canonicalRoot.mjs'))).toBe(true)
  })

  it('skips tests, frozen inputs, and the gate itself', () => {
    expect(scannedPaths([
      'skills/ready-defects/scripts/test/orchestrate.test.mjs',
      'skills/qa-plan-orchestrator/benchmarks/plan-quality/test/campaign/x.test.mjs',
      'skills/qa-plan-orchestrator/benchmarks/plan-quality/campaigns/example/frozen-inputs/a.js',
      SELF,
    ])).toEqual([])
  })

  it('detects a re-introduced git-toplevel output root (the gate itself is live)', () => {
    const reintroduced = 'REPO_ROOT="$(git -C "$SCRIPT_DIR" rev-parse --show-toplevel)"\nRUN_DIR="${REPO_ROOT}/output/rca/X"\n'
    expect(offendingLines('skills/example/run.sh', reintroduced)).toHaveLength(1)
  })

  it('allows CODE_ROOT from SKILL_ROOT/../.. when it is not the output root', () => {
    const allowed = 'CODE_ROOT="$(cd "${SKILL_ROOT}/../.." && pwd)"\nRUNS_ROOT="${REPO_ROOT}/output/qa-browser-test"\n'
    expect(offendingLines('skills/qa-browser-test/scripts/lib/common.sh', allowed)).toEqual([])
  })
})
