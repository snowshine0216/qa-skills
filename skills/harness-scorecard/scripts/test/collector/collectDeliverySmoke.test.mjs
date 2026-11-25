// `run.mjs collect --sources delivery --release 26.12` end to end in a child process: the real
// jira-read.sh allowlist over a fake jira-rest.sh (HARNESS_JIRA_REST_LIB) that serves the delivery
// fixtures by URL, a fake `gh` first on PATH that answers PR searches (T4) and closed MOSS PRs' comment
// reads (T5) from the golden fixtures and refuses any other command, and a temp
// data root (QA_SKILLS_MAIN_ROOT). Nothing reaches Jira or GitHub.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BASH_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { openStore } from '../../lib/ledger/store.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(HERE, '..', '..', '..', '..', '..')
const FIXTURES = join(HERE, '..', 'fixtures', 'delivery')

// Routes each GET by its URL; logs it so the test can see which calls were made.
const FAKE_REST = `
jira_require_runtime() { :; }
jira_api_base() { printf '%s' 'https://jira.test/rest/api/3'; }
jira_curl_json() {
  printf '%s %s\\n' "$1" "$2" >> "$FAKE_REST_LOG"
  local url="$2" file=''
  case "$url" in
    */search/jql?jql=issuetype%20%3D%20Feature*) file="$FIXTURE_DIR/search-features-26.12.json" ;;
    */search/jql?jql=issuetype%20%3D%20Story*) file="$FIXTURE_DIR/search-er-stories-26.12.json" ;;
    */search/jql?jql=*Affected%20Customers*) file="$FIXTURE_DIR/search-customers-26.12.json" ;;
    */search/jql?jql=issuetype%20%3D%20Defect*) file="$FIXTURE_DIR/search-defects-26.12.json" ;;
    */search/jql?jql=parent%20in*) printf '{"isLast":true,"issues":[]}'; return 0 ;;
    */changelog?startAt=*)
      local key start
      key=$(sed -E 's#.*/issue/([A-Z0-9_]+-[0-9]+)/changelog.*#\\1#' <<<"$url")
      start=$(sed -E 's#.*startAt=([0-9]+).*#\\1#' <<<"$url")
      file="$FIXTURE_DIR/changelog-$key-$start.json" ;;
  esac
  [[ -n "$file" && -f "$file" ]] && { cat "$file"; return 0; }
  echo 'curl: (22) The requested URL returned error: 404' >&2; return 22
}
`

// Logs its arguments; answers `gh search prs` from the golden hits (a title containing a queried key, like
// GitHub), `gh pr view <n> -R <repo> --json comments` from the golden comments (T5), the title of the one
// introducing PR (T6, `--json title,number,url`), and refuses anything else.
const FAKE_GH = `#!${process.execPath}
const { appendFileSync, readFileSync } = require('node:fs')
const args = process.argv.slice(2)
appendFileSync(process.env.FAKE_GH_LOG, args.join(' ') + '\\n')
const load = (name) => JSON.parse(readFileSync(process.env.FIXTURE_DIR + '/' + name + '.json', 'utf8'))
if (args[0] === 'search' && args[1] === 'prs') {
  const keys = args[2].replace(/\\s+in:title$/, '').split(' OR ')
  process.stdout.write(JSON.stringify(load('gh-search-prs-BCIN-6386').filter((h) => keys.some((k) => h.title.includes(k)))))
  process.exit(0)
}
if (args[0] === 'pr' && args[1] === 'view' && args[3] === '-R' && args.slice(5).join(' ') === '--json comments' && args.length === 7) {
  const comments = load('gh-pr-comments-BCIN-6386')[args[4] + '#' + args[2]]
  if (comments) { process.stdout.write(JSON.stringify(comments)); process.exit(0) }
}
if (args[0] === 'pr' && args[1] === 'view' && args[3] === '-R' && args.slice(5).join(' ') === '--json title,number,url' && args.length === 7
  && args[4] === 'mstr-kiai/server' && args[2] === '12147') {
  process.stdout.write(JSON.stringify({ title: 'BCIN-6100 Export: delegate to the template iterator', number: 12147, url: 'https://github.com/mstr-kiai/server/pull/12147' }))
  process.exit(0)
}
process.stderr.write('unexpected gh call\\n')
process.exit(1)
`

describe('run.mjs collect --sources delivery (child process)', () => {
  let root, dir
  beforeEach(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), 'hs-delivery-smoke-')))
    dir = mkdtempSync(join(tmpdir(), 'hs-delivery-rest-'))
    writeFileSync(join(dir, 'jira-rest.sh'), FAKE_REST)
    mkdirSync(join(dir, 'bin'))
    writeFileSync(join(dir, 'bin', 'gh'), FAKE_GH, { mode: 0o755 })
  })
  afterEach(() => {
    rmSync(root, { recursive: true, force: true })
    rmSync(dir, { recursive: true, force: true })
  })

  const collect = (...args) => spawnSync(process.execPath, ['skills/harness-scorecard/scripts/run.mjs', 'collect', ...args], {
    cwd: REPO_ROOT, encoding: 'utf8', timeout: BASH_TIMEOUT_MS,
    env: { ...process.env, QA_SKILLS_MAIN_ROOT: root, HARNESS_JIRA_REST_LIB: join(dir, 'jira-rest.sh'), FAKE_REST_LOG: join(dir, 'requests.log'), FIXTURE_DIR: FIXTURES,
      PATH: `${join(dir, 'bin')}:${process.env.PATH}`, FAKE_GH_LOG: join(dir, 'gh.log'),
      // The fake gh answers at once: no 2.5 s pacer gap between its searches (pacer.mjs minGapFrom).
      HARNESS_DELIVERY_MIN_GAP_MS: '0' },
  })

  // Every defect search is answered with the whole defect fixture and every family search with none,
  // so the reader joins by the fields alone: BCIN-6386's 14 links, BCIN-6160 (parent BCIN-6000) and
  // BCIN-6170 (linked to BCIN-6001) = 16 delivery-defect rows (T3).
  // T6: plus the release's customer search (5 delivery-customer rows) and one validated causation.json under
  // the data root (1 delivery-causation row, its own receipt), whose introducing PR title is read once.
  it('reads 26.12 into delivery-feature and delivery-defect rows with one partial-free receipt, GET only', () => {
    const analysis = join(root, 'output', 'customer-defect-analysis', 'BCIN-9003', 'analysis')
    mkdirSync(analysis, { recursive: true })
    writeFileSync(join(analysis, 'causation.json'), JSON.stringify({
      schemaVersion: 2, changeStatus: 'proven-regression', causalStatus: 'established',
      candidateChanges: [{ url: 'https://github.com/mstr-kiai/server/pull/12147', role: 'introducing', mergeDate: '2026-05-19', withinFirstBadWindow: true }],
    }))
    const result = collect('--sources', 'delivery', '--release', '26.12')
    expect(result.status).toBe(0)
    const body = JSON.parse(result.stdout.split('\n')[0])
    expect(body).toMatchObject({
      exitCode: 0, written: 38, rejected: 0, sources: ['delivery'],
      receipts: [{ sourceId: 'delivery@26.12', status: 'ok', itemsRead: 37 }, { sourceId: 'delivery-causation', status: 'ok', itemsRead: 1 }],
    })
    const store = openStore(join(root, 'output', 'harness-scorecard', 'ledger.sqlite'))
    const rows = store.latestRows()
    store.close()
    expect(rows.filter((r) => r.lane === 'delivery-feature').map((r) => r.id)).toEqual(['delivery-feature:26.12:BCIN-6000', 'delivery-feature:26.12:BCIN-6001', 'delivery-feature:26.12:BCIN-6386'])
    expect(rows.filter((r) => r.lane === 'delivery-defect' && r.facts.featureKey === 'BCIN-6386')).toHaveLength(14)
    expect(rows.find((r) => r.id === 'delivery-feature:26.12:BCIN-6000').facts.transitions).toHaveLength(4)
    const requests = readFileSync(join(dir, 'requests.log'), 'utf8').split('\n').filter(Boolean)
    expect(requests.every((line) => line.startsWith('GET '))).toBe(true)
    expect(requests.some((line) => line.includes('linkedIssues%28BCIN-6386%29'))).toBe(true)
    // T4: the 16 defect keys in 4 read-only PR searches of at most 5 keys, every configured owner.
    const gh = readFileSync(join(dir, 'gh.log'), 'utf8').split('\n').filter(Boolean)
    expect(gh).toHaveLength(11)
    expect(gh.slice(0, 4).every((line) => line.startsWith('search prs ') && line.includes('--owner mstr-kiai --owner mstr-modules'))).toBe(true)
    // T6: the causation read comes last: one read-only title read of the introducing PR.
    expect(gh[10]).toBe('pr view 12147 -R mstr-kiai/server --json title,number,url')
    expect(rows.filter((r) => r.lane === 'delivery-customer')).toHaveLength(5)
    expect(rows.find((r) => r.id === 'delivery-causation:BCIN-9003').facts.introducingPr.keys).toEqual(['BCIN-6100'])
    expect(requests.filter((line) => line.includes('Affected%20Customers'))).toHaveLength(1)
    // T5: then one read-only comments read per closed MOSS PR of the golden case, and no other gh command.
    expect(gh.slice(4, 10).sort()).toEqual([
      'pr view 1898 -R mstr-kiai/react-report-editor --json comments', 'pr view 1900 -R mstr-kiai/react-report-editor --json comments',
      'pr view 1916 -R mstr-kiai/react-report-editor --json comments', 'pr view 25611 -R mstr-kiai/web-dossier --json comments',
      'pr view 939 -R mstr-kiai/workstation-homescreen-admin --json comments', 'pr view 944 -R mstr-kiai/workstation-homescreen-admin --json comments',
    ])
    expect(body.notes.delivery.releases[0].prs).toMatchObject({ searches: 4, keysSearched: 16, prRows: 13, commentsRead: 6, commentsFailed: 0 })
    expect(rows.find((r) => r.id === 'delivery-pr:26.12:mstr-kiai/web-dossier#25611:BCIN-10868').facts.closeComment)
      .toEqual({ author: 'svs-moss_mstr', createdAt: '2026-11-19T09:30:00Z', body: 'Closing: BCIN-10868 was resolved as Will Not Fix.' })
  }, 2 * BASH_TIMEOUT_MS)

  it('refuses an untracked release before reading anything', () => {
    const result = collect('--sources', 'delivery', '--release', '27.1')
    expect(result.status).toBe(1)
    expect(JSON.parse(result.stdout.split('\n')[0])).toMatchObject({ exitCode: 1, error: 'RELEASE_NOT_TRACKED' })
    expect(existsSync(join(dir, 'requests.log'))).toBe(false)
  }, 2 * BASH_TIMEOUT_MS)
})
