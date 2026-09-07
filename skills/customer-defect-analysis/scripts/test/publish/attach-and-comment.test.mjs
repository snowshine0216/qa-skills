import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { afterEach, describe, expect, it } from 'vitest'
import { rmSync } from 'node:fs'
import { BASH_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { baseLedger } from '../causation/fixtures.mjs'
import { reproducedCommentDraft } from '../draft/comment-draft.mjs'
import { buildObjectSelection } from '../../lib/reproduction/object-selection.mjs'
import { renderDeploymentLineage } from '../../lib/diagnosis/deployment-lineage.mjs'
import { renderCodePathFindings } from '../../lib/diagnosis/smoking-gun.mjs'
import { renderRecommendedOwnership } from '../../lib/routing/team-routing.mjs'

const SCRIPT = fileURLToPath(
  new URL('../../lib/publish/attach-and-comment.sh', import.meta.url),
)
const SECRET = 'cda-dry-run-secret-token-do-not-print'
const temps = []

function makeWorkspace() {
  const dir = mkdtempSync(join(tmpdir(), 'cda-attach-'))
  temps.push(dir)
  const analysisDir = join(dir, 'analysis')
  mkdirSync(analysisDir, { recursive: true })
  const ledger = baseLedger()
  writeFileSync(join(analysisDir, 'root-cause.md'), reproducedCommentDraft(ledger))
  writeFileSync(join(analysisDir, 'causation.json'), JSON.stringify(ledger, null, 2))
  for (const locator of [
    'requirements/supported-behavior.md',
    'inhouse/repro.png',
    'src/guard.ts',
    'analysis/git-blame-guard.txt',
  ]) {
    const path = join(dir, locator)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, 'captured evidence')
  }
  writeFileSync(join(analysisDir, 'shot1.png'), 'png')
  return analysisDir
}

function writeComplaintIdentity(analysisDir) {
  const contract = {
    schemaVersion: 2,
    vizType: { statement: 'Grid visualization with metrics', evidence: ['ticket/description.md'] },
    slots: {
      metrics: ['Revenue'], breakBy: [], trend: [],
      evidence: ['ticket/description.md'],
    },
    filtersAndParameters: {
      statement: 'No additional filters recorded in the description',
      evidence: ['ticket/description.md'],
    },
    target: {
      kind: 'information-window',
      statement: 'Information window for the grid visualization',
      evidence: ['ticket/description.md'],
    },
    customerSymptom: {
      kind: 'target-opens-empty',
      statement: 'Information window opens with no data',
      evidence: ['ticket/description.md'],
    },
    surface: {
      kind: 'consumption',
      statement: 'Presentation-mode grid visualization',
      evidence: ['ticket/description.md'],
    },
    objectKind: {
      kind: 'visualization',
      statement: 'Grid visualization',
      evidence: ['ticket/description.md'],
    },
  }
  const reconstruction = {
    summary: 'Reconstruction follows the original complaint description',
    provenance: 'original',
    borrowedFrom: null,
    vizType: { statement: contract.vizType.statement },
    slots: { metrics: ['Revenue'], breakBy: [], trend: [] },
    customerSymptom: { kind: 'target-opens-empty' },
    surface: { kind: 'consumption' },
    objectKind: { kind: 'visualization' },
    evidence: ['ticket/description.md'],
  }
  writeFileSync(join(analysisDir, 'complaint-contract.json'), JSON.stringify(contract))
  writeFileSync(join(analysisDir, 'reproduction-equivalence.json'), JSON.stringify({
    schemaVersion: 2,
    comparedTo: 'customer-complaint-contract',
    dimensions: [
      { id: 'vizType', loadBearing: true, verdict: 'match', observed: contract.vizType.statement, evidence: ['inhouse/repro.png'] },
      { id: 'slots', loadBearing: true, verdict: 'match', observed: 'Revenue with no trend', evidence: ['inhouse/repro.png'] },
      { id: 'filtersAndParameters', loadBearing: true, verdict: 'match', observed: contract.filtersAndParameters.statement, evidence: ['inhouse/repro.png'] },
      { id: 'target', loadBearing: true, verdict: 'match', observed: contract.target.statement, evidence: ['inhouse/repro.png'] },
      { id: 'customerSymptom', loadBearing: true, verdict: 'match', observed: contract.customerSymptom.statement, evidence: ['inhouse/repro.png'] },
      { id: 'surface', loadBearing: true, verdict: 'match', observed: contract.surface.statement, evidence: ['inhouse/repro.png'] },
      { id: 'objectKind', loadBearing: true, verdict: 'match', observed: contract.objectKind.statement, evidence: ['inhouse/repro.png'] },
    ],
    outcome: 'equivalent',
  }))
  writeFileSync(join(analysisDir, 'evidence-layers.json'), JSON.stringify({
    schemaVersion: 1,
    layers: {
      originalComplaint: {
        summary: 'Customer reported an empty information window',
        evidence: ['ticket/description.md'],
      },
      attachments: {
        summary: 'No Jira attachments were present on the ticket',
        evidence: [],
      },
      reconstruction,
      relatedTickets: { keys: [], evidence: [] },
    },
    conflicts: [],
  }))
}

function runScript(args, envExtra, cwd) {
  return spawnSync('bash', [SCRIPT, ...args], {
    cwd,
    encoding: 'utf8',
    timeout: BASH_TIMEOUT_MS,
    env: {
      ...process.env,
      ...envExtra,
    },
  })
}

function writeMockCurl(dir, {
  attachBody = '{"ok":true}',
  attachExit = 0,
  commentBody = '{"ok":true}',
  commentExit = 0,
  recordFormFile = '',
} = {}) {
  const mockCurl = join(dir, 'mock-curl')
  writeFileSync(
    mockCurl,
    `#!/usr/bin/env bash
out=""
next_is_out=0
url=""
has_fail=0
has_fail_with_body=0
form_log='${recordFormFile}'
for arg in "$@"; do
  if [[ "$next_is_out" -eq 1 ]]; then
    out="$arg"
    next_is_out=0
    continue
  fi
  if [[ "$arg" == "-o" ]]; then
    next_is_out=1
    continue
  fi
  if [[ "$arg" == "--fail-with-body" ]]; then
    has_fail_with_body=1
  elif [[ "$arg" == "--fail" ]]; then
    has_fail=1
  fi
  if [[ -n "$form_log" && "$arg" == file=@* ]]; then
    printf '%s\n' "$arg" >> "$form_log"
  fi
  if [[ "$arg" == *"/attachments"* || "$arg" == *"/comment"* ]]; then
    url="$arg"
  fi
done
write_body() {
  if [[ "$has_fail" -eq 1 && "$has_fail_with_body" -eq 0 ]]; then
    return
  fi
  if [[ -n "$out" ]]; then
    printf '%s' "$1" > "$out"
  else
    printf '%s' "$1"
  fi
}

if [[ "$url" == *"/attachments"* ]]; then
  write_body '${attachBody}'
  exit ${attachExit}
fi
if [[ "$url" == *"/comment"* ]]; then
  write_body '${commentBody}'
  exit ${commentExit}
fi
exit 0
`,
  )
  chmodSync(mockCurl, 0o755)
  return mockCurl
}

function writeMutatingNode(dir, findingsPath) {
  const wrapperDir = join(dir, 'node-wrapper')
  const replacement = join(dir, 'mutated-findings.md')
  const wrapper = join(wrapperDir, 'node')
  mkdirSync(wrapperDir, { recursive: true })
  writeFileSync(replacement, '## MUTATED AFTER PREFLIGHT\n\nThis body was not validated.')
  writeFileSync(wrapper, `#!/usr/bin/env bash
if [[ "\${1:-}" == *"causation-preflight.mjs" ]]; then
  '${process.execPath}' "$@"
  status=$?
  if [[ "$status" -eq 0 ]]; then
    cp '${replacement}' '${findingsPath}'
  fi
  exit "$status"
fi
exec '${process.execPath}' "$@"
`)
  chmodSync(wrapper, 0o755)
  return wrapperDir
}

afterEach(() => {
  while (temps.length > 0) {
    rmSync(temps.pop(), { recursive: true, force: true })
  }
})

describe('attach-and-comment.sh', () => {
  it('dry-runs a complete schema-v2 reproduce workflow through the real publish boundary', { timeout: 65000 }, () => {
    const cwd = makeWorkspace()
    const root = dirname(cwd)
    const route = {
      recommendedTeam: 'Visualization Engineering',
      reason: 'Captured ownership evidence identifies the component team.',
      evidence: ['analysis/ownership.md'], confidence: 'high', alternatives: [], currentAssignee: 'Triage',
    }
    const action = { id: 'repro-1', startedAt: 10, completedAt: 20 }
    const layerEvidence = {
      runtimeEvidence: ['analysis/network/captures.json', 'analysis/console/events.json'],
      discriminatingEvidence: ['analysis/client-control.md'],
      clientFailureEvidence: ['analysis/console/events.json'],
    }
    const ledger = {
      ...baseLedger(), schemaVersion: 2, failureLayer: 'frontend-client', failureLayerEvidence: layerEvidence,
    }
    const candidates = [{ name: 'Revenue dossier', object_type: 'dossier', capabilities: ['filter'] }]
    const criteria = { keywords: 'revenue', requiredCapabilities: ['filter'] }
    const decisionEvidence = { configuration: [], mobile: [], web: ['ticket/description.md'] }
    mkdirSync(join(root, 'ticket'), { recursive: true })
    mkdirSync(join(cwd, 'network'), { recursive: true })
    mkdirSync(join(cwd, 'console'), { recursive: true })
    for (const artifact of [
      'analysis/ownership.md', 'analysis/network/captures.json', 'analysis/console/events.json', 'analysis/client-control.md',
    ]) writeFileSync(join(root, artifact), 'captured evidence')
    writeFileSync(join(root, 'ticket', 'description.md'), 'captured intake evidence')
    writeFileSync(join(root, 'ticket/jira.json'), JSON.stringify({ fields: { attachment: [] } }))
    writeFileSync(join(cwd, 'workflow-schema.json'), JSON.stringify({ version: 2 }))
    writeFileSync(join(cwd, 'attachment-review.json'), JSON.stringify({ rows: [] }))
    writeComplaintIdentity(cwd)
    writeFileSync(join(cwd, 'intake-decision.json'), JSON.stringify({
      mode: 'reproduce-and-diagnose', evidence: decisionEvidence,
      rationale: 'No configuration or mobile evidence is present, so in-house reproduction and diagnosis are required.', ambiguity: [],
    }))
    writeFileSync(join(cwd, 'team-routing.json'), JSON.stringify(route))
    writeFileSync(join(cwd, 'object-selection.json'), JSON.stringify({
      envId: 'tec-l-1183620', inventoryQuery: {
        command: 'strategy-object-inventory query', envId: 'tec-l-1183620', terms: ['revenue'],
        type: null, feature: null, limit: 20,
      },
      ...buildObjectSelection({
        candidates, criteria,
        adequacyRationale: {
          statement: 'The reusable Revenue dossier has the required revenue match and filter capability.',
          evidence: ['ticket/description.md'],
        },
      }),
    }))
    writeFileSync(join(cwd, 'runtime-evidence.json'), JSON.stringify({
      valid: true, hooksInstalledAt: 1, action,
      network: [{ actionId: 'repro-1', timestamp: 12, method: 'GET', url: '/api/repro', status: 200 }],
      consoleEvents: [{ actionId: 'repro-1', timestamp: 13, level: 'error', message: 'render', source: {}, stack: null }],
      networkArtifact: 'analysis/network/captures.json', consoleArtifact: 'analysis/console/events.json',
    }))
    writeFileSync(join(root, 'analysis/network/captures.json'), JSON.stringify([{ actionId: 'repro-1', timestamp: 12, method: 'GET', url: '/api/repro', status: 200 }]))
    writeFileSync(join(root, 'analysis/console/events.json'), JSON.stringify([{ actionId: 'repro-1', timestamp: 13, level: 'error', message: 'render', source: {}, stack: null }]))
    writeFileSync(join(cwd, 'repro-status.json'), JSON.stringify({
      inhouseStatus: 'reproduced-confirmed',
      logins: [{
        env: 'inhouse',
        url: 'https://tec-l-1183620.labs.microstrategy.com/MicroStrategyLibrary',
        project: 'MicroStrategy Tutorial',
        user: 'mstr1',
      }],
    }))
    writeFileSync(join(cwd, 'failure-layer.json'), JSON.stringify({
      failureLayer: 'frontend-client', serverContractSatisfied: true,
      runtimeEvidence: layerEvidence.runtimeEvidence,
      discriminatingEvidence: layerEvidence.discriminatingEvidence, clientFailureEvidence: layerEvidence.clientFailureEvidence,
    }))
    writeFileSync(join(cwd, 'causation.json'), JSON.stringify(ledger, null, 2))
    const smokingGun = {
      status: 'located',
      repository: 'ssf',
      path: 'ssf.js',
      symbol: 'write_date',
      locator: 'analysis/ssf-write-date-case-115.txt',
      liveInput: 'rv=0.006246217131634',
      observedOutput: '00:08:00',
      expectedOutput: '00:09:00',
      seNextCheck: 'Unit format rv=0.006246217131634 mask hh:mm:ss and expect 00:09:00.',
      evidence: ['analysis/ssf-write-date-case-115.txt'],
    }
    writeFileSync(join(cwd, 'smoking-gun.json'), JSON.stringify(smokingGun, null, 2))
    writeFileSync(join(root, smokingGun.locator), 'case 115 wraps 59.673s to 00 without carrying a minute')
    const lineage = {
      status: 'located',
      libraryVersion: '11.6.0700.00397J',
      iServerVersion: '11.6.0700.00500',
      librarySource: 'api-status',
      iServerSource: 'api-status',
      evidence: ['analysis/library-status.json'],
    }
    writeFileSync(join(cwd, 'library-status.json'), JSON.stringify({
      webVersion: lineage.libraryVersion,
      iServerVersion: lineage.iServerVersion,
    }, null, 2))
    writeFileSync(join(cwd, 'deployment-lineage.json'), JSON.stringify(lineage, null, 2))
    writeFileSync(join(cwd, 'root-cause.md'), reproducedCommentDraft(ledger, {
      ownership: renderRecommendedOwnership(route),
      codePath: renderCodePathFindings(smokingGun),
      lineage: renderDeploymentLineage(lineage),
      nextChecks: smokingGun.seNextCheck,
    }))
    const curlLog = join(cwd, 'curl.log')
    const mockCurl = writeMockCurl(cwd, { recordFormFile: curlLog })
    const result = runScript(['--issue', 'BCFR-5960', '--findings', 'root-cause.md', '--dry-run'], {
      JIRA_API_TOKEN: SECRET, JIRA_BASE_URL: 'https://example.atlassian.net', JIRA_USER_EMAIL: 'qa@example.com', CDA_CURL: mockCurl,
    }, cwd)
    expect(result.status, `${result.stdout}${result.stderr}`).toBe(0)
    expect(result.stdout).toContain('h2. BCFR-5960')
    expect(result.stdout).toContain('h3. Investigation result')
    expect(`${result.stdout}${result.stderr}`).not.toContain(SECRET)
    expect(() => readFileSync(curlLog, 'utf8')).toThrow()
  })

  it('dry-run prints both URLs and wiki, exits 0, and never prints the token', { timeout: 65000 }, () => {
    const cwd = makeWorkspace()
    const result = runScript(
      ['--issue', 'BCFR-5960', '--findings', 'root-cause.md', '--file', 'shot1.png', '--dry-run'],
      {
        JIRA_API_TOKEN: SECRET,
        JIRA_BASE_URL: 'https://example.atlassian.net',
        JIRA_USER_EMAIL: 'qa@example.com',
      },
      cwd,
    )
    const combined = `${result.stdout}${result.stderr}`
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('https://example.atlassian.net/rest/api/3/issue/BCFR-5960/attachments')
    expect(result.stdout).toContain('https://example.atlassian.net/rest/api/2/issue/BCFR-5960/comment')
    expect(result.stdout).toContain('h2. BCFR-5960')
    expect(result.stdout).toContain('h3. Investigation result')
    expect(result.stdout).toContain('!shot1.png|thumbnail!')
    expect(combined).not.toContain(SECRET)
  })

  it('publishes the validated snapshot when findings mutate after preflight', { timeout: 65000 }, () => {
    const cwd = makeWorkspace()
    const findingsPath = join(cwd, 'root-cause.md')
    const wrapperDir = writeMutatingNode(cwd, findingsPath)
    const result = runScript(
      ['--issue', 'BCFR-5960', '--findings', 'root-cause.md', '--dry-run'],
      {
        JIRA_API_TOKEN: SECRET,
        JIRA_BASE_URL: 'https://example.atlassian.net',
        JIRA_USER_EMAIL: 'qa@example.com',
        PATH: `${wrapperDir}:${process.env.PATH}`,
      },
      cwd,
    )

    expect(result.status).toBe(0)
    expect(readFileSync(findingsPath, 'utf8')).toContain('MUTATED AFTER PREFLIGHT')
    expect(result.stdout).toContain('FixturePass123')
    expect(result.stdout).not.toContain('MUTATED AFTER PREFLIGHT')
  })

  it('accepts an absolute --file path on dry-run', { timeout: 65000 }, () => {
    const cwd = makeWorkspace()
    const absFile = join(cwd, 'shot1.png')
    const result = runScript(
      ['--issue', 'BCFR-5960', '--findings', 'root-cause.md', '--file', absFile, '--dry-run'],
      {
        JIRA_API_TOKEN: SECRET,
        JIRA_BASE_URL: 'https://example.atlassian.net',
        JIRA_USER_EMAIL: 'qa@example.com',
      },
      cwd,
    )
    const combined = `${result.stdout}${result.stderr}`
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('!shot1.png|thumbnail!')
    expect(combined).not.toContain('Unsafe filename')
  })

  it('dry-run uses parent-prefixed thumbnails when basenames collide', { timeout: 65000 }, () => {
    const cwd = makeWorkspace()
    mkdirSync(join(cwd, 'customer-env'), { recursive: true })
    mkdirSync(join(cwd, 'inhouse'), { recursive: true })
    writeFileSync(join(cwd, 'customer-env', 'shot.png'), 'png')
    writeFileSync(join(cwd, 'inhouse', 'shot.png'), 'png')
    const result = runScript(
      [
        '--issue', 'BCFR-5960',
        '--findings', 'root-cause.md',
        '--file', 'customer-env/shot.png',
        '--file', 'inhouse/shot.png',
        '--dry-run',
      ],
      {
        JIRA_API_TOKEN: SECRET,
        JIRA_BASE_URL: 'https://example.atlassian.net',
        JIRA_USER_EMAIL: 'qa@example.com',
      },
      cwd,
    )
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('!customer-env-shot.png|thumbnail!')
    expect(result.stdout).toContain('!inhouse-shot.png|thumbnail!')
    expect(result.stdout).not.toContain('!shot.png|thumbnail!')
  })

  it('exits 2 when credentials are missing', { timeout: 65000 }, () => {
    const cwd = makeWorkspace()
    const emptyEnv = join(cwd, 'empty.env')
    writeFileSync(emptyEnv, '')
    const env = { ...process.env, JIRA_ENV_FILE: emptyEnv }
    delete env.JIRA_API_TOKEN
    delete env.JIRA_BASE_URL
    delete env.JIRA_USER_EMAIL
    delete env.JIRA_EMAIL
    delete env.JIRA_LOGIN
    const result = spawnSync(
      'bash',
      [SCRIPT, '--issue', 'BCFR-5960', '--findings', 'root-cause.md', '--file', 'shot1.png', '--dry-run'],
      { cwd, encoding: 'utf8', timeout: BASH_TIMEOUT_MS, env },
    )
    expect(result.status).toBe(2)
    expect(`${result.stdout}${result.stderr}`).not.toMatch(/JIRA_API_TOKEN=\S+/)
  })

  it('exits 1 on usage error', { timeout: 65000 }, () => {
    const cwd = makeWorkspace()
    const result = runScript(
      ['--findings', 'root-cause.md'],
      {
        JIRA_API_TOKEN: SECRET,
        JIRA_BASE_URL: 'https://example.atlassian.net',
        JIRA_USER_EMAIL: 'qa@example.com',
      },
      cwd,
    )
    expect(result.status).toBe(1)
  })

  it('exits 1 when --file is missing, including on dry-run', { timeout: 65000 }, () => {
    const cwd = makeWorkspace()
    const missing = 'missing-shot.png'
    const result = runScript(
      ['--issue', 'BCFR-5960', '--findings', 'root-cause.md', '--file', missing, '--dry-run'],
      {
        JIRA_API_TOKEN: SECRET,
        JIRA_BASE_URL: 'https://example.atlassian.net',
        JIRA_USER_EMAIL: 'qa@example.com',
      },
      cwd,
    )
    const combined = `${result.stdout}${result.stderr}`
    expect(result.status).toBe(1)
    expect(combined).toMatch(/not found/)
    expect(combined).toContain(missing)
    expect(combined).not.toContain(SECRET)
  })

  it.each(['--dry-run', 'live'])('blocks unsupported conclusions before attachment I/O in %s mode', { timeout: 65000 }, (mode) => {
    const cwd = makeWorkspace()
    const curlLog = join(cwd, 'curl.log')
    const mockCurl = writeMockCurl(cwd, { recordFormFile: curlLog })
    writeFileSync(join(cwd, 'root-cause.md'), reproducedCommentDraft(baseLedger(), {
      actualResult: 'This is a product regression.',
    }))
    const args = ['--issue', 'BCFR-5960', '--findings', 'root-cause.md', '--file', 'shot1.png']
    if (mode === '--dry-run') args.push('--dry-run')
    const result = runScript(args, {
      JIRA_API_TOKEN: SECRET,
      JIRA_BASE_URL: 'https://example.atlassian.net',
      JIRA_USER_EMAIL: 'qa@example.com',
      CDA_CURL: mockCurl,
    }, cwd)
    expect(result.status).toBe(1)
    expect(`${result.stdout}${result.stderr}`).toMatch(/Causation preflight failed/)
    expect(() => readFileSync(curlLog, 'utf8')).toThrow()
  })

  it('requires causation.json before loading Jira credentials', { timeout: 65000 }, () => {
    const cwd = makeWorkspace()
    rmSync(join(cwd, 'causation.json'))
    const result = runScript(
      ['--issue', 'BCFR-5960', '--findings', 'root-cause.md', '--dry-run'],
      {},
      cwd,
    )
    expect(result.status).toBe(1)
    expect(`${result.stdout}${result.stderr}`).toMatch(/Causation ledger not found/)
    expect(`${result.stdout}${result.stderr}`).not.toMatch(/JIRA_API_TOKEN and JIRA_BASE_URL are required/)
  })

  it('stops an enhanced run with missing workflow artifacts before credentials or attachment I/O', { timeout: 65000 }, () => {
    const cwd = makeWorkspace()
    const ledger = {
      ...baseLedger(),
      schemaVersion: 2,
      failureLayer: 'unresolved',
      failureLayerEvidence: { runtimeEvidence: ['analysis/network/captures.json'] },
    }
    writeFileSync(join(cwd, 'causation.json'), JSON.stringify(ledger, null, 2))
    writeFileSync(join(cwd, 'root-cause.md'), reproducedCommentDraft(ledger))
    const curlLog = join(cwd, 'curl.log')
    const mockCurl = writeMockCurl(cwd, { recordFormFile: curlLog })
    const result = runScript(
      ['--issue', 'BCFR-5960', '--findings', 'root-cause.md', '--file', 'shot1.png', '--dry-run'],
      { CDA_CURL: mockCurl },
      cwd,
    )
    const combined = `${result.stdout}${result.stderr}`
    expect(result.status).toBe(1)
    expect(combined).toMatch(/ticket Jira snapshot is required/)
    expect(combined).not.toMatch(/JIRA_API_TOKEN and JIRA_BASE_URL are required/)
    expect(() => readFileSync(curlLog, 'utf8')).toThrow()
  })

  it('stops invalid enhanced team routing before credentials or attachment I/O', { timeout: 65000 }, () => {
    const cwd = makeWorkspace()
    const root = dirname(cwd)
    const ledger = {
      ...baseLedger(), schemaVersion: 2, failureLayer: 'unresolved',
      failureLayerEvidence: { runtimeEvidence: ['analysis/network/captures.json'] },
    }
    mkdirSync(join(root, 'ticket'), { recursive: true })
    mkdirSync(join(cwd, 'network'), { recursive: true })
    writeFileSync(join(cwd, 'network', 'captures.json'), 'captured')
    writeFileSync(join(root, 'ticket', 'jira.json'), JSON.stringify({ fields: { attachment: [] } }))
    writeFileSync(join(root, 'ticket', 'description.md'), 'captured intake evidence')
    writeFileSync(join(cwd, 'attachment-review.json'), JSON.stringify({ rows: [] }))
    writeComplaintIdentity(cwd)
    writeFileSync(join(cwd, 'intake-decision.json'), JSON.stringify({ mode: 'artifact-only' }))
    writeFileSync(join(cwd, 'team-routing.json'), JSON.stringify({
      recommendedTeam: 'Visualization', reason: '', evidence: [], confidence: 'high', alternatives: [],
    }))
    writeFileSync(join(cwd, 'causation.json'), JSON.stringify(ledger, null, 2))
    writeFileSync(join(cwd, 'root-cause.md'), reproducedCommentDraft(ledger, {
      ownership: 'Unvalidated prose.',
    }))
    const result = runScript(
      ['--issue', 'BCFR-5960', '--findings', 'root-cause.md', '--dry-run'], {}, cwd,
    )
    const combined = `${result.stdout}${result.stderr}`
    expect(result.status).toBe(1)
    expect(combined).toMatch(/team routing is invalid/)
    expect(combined).not.toMatch(/JIRA_API_TOKEN and JIRA_BASE_URL are required/)
  })

  it('includes connect-timeout and max-time on both curl calls', () => {
    const source = readFileSync(SCRIPT, 'utf8')
    const connectMatches = source.match(/--connect-timeout 10/g) ?? []
    const maxTimeMatches = source.match(/--max-time 60/g) ?? []
    const failWithBodyMatches = source.match(/--fail-with-body/g) ?? []
    expect(connectMatches.length).toBeGreaterThanOrEqual(2)
    expect(maxTimeMatches.length).toBeGreaterThanOrEqual(2)
    expect(failWithBodyMatches.length).toBeGreaterThanOrEqual(2)
  })

  it('warns and exits non-zero when comment fails after a successful attach', { timeout: 65000 }, () => {
    const cwd = makeWorkspace()
    const mockCurl = writeMockCurl(cwd, {
      commentBody: '{"errorMessages":["You do not have permission to comment on this issue."],"errors":{}}',
      commentExit: 22,
    })
    const result = runScript(
      ['--issue', 'BCFR-5960', '--findings', 'root-cause.md', '--file', 'shot1.png'],
      {
        JIRA_API_TOKEN: SECRET,
        JIRA_BASE_URL: 'https://example.atlassian.net',
        JIRA_USER_EMAIL: 'qa@example.com',
        CDA_CURL: mockCurl,
      },
      cwd,
    )
    const combined = `${result.stdout}${result.stderr}`
    expect(result.status).not.toBe(0)
    expect(combined).toContain('errorMessages')
    expect(combined).toContain('You do not have permission to comment on this issue.')
    expect(combined).toContain(
      'Attached 1 file(s); comment failed. Re-run will re-upload those files.',
    )
    expect(combined).not.toContain(SECRET)
    expect(combined).not.toMatch(/JIRA_API_TOKEN/)
  })

  it('prints Jira errorMessages when attach fails', { timeout: 65000 }, () => {
    const cwd = makeWorkspace()
    const mockCurl = writeMockCurl(cwd, {
      attachBody: '{"errorMessages":["You do not have permission to attach files to this issue."],"errors":{}}',
      attachExit: 22,
    })
    const result = runScript(
      ['--issue', 'BCFR-5960', '--findings', 'root-cause.md', '--file', 'shot1.png'],
      {
        JIRA_API_TOKEN: SECRET,
        JIRA_BASE_URL: 'https://example.atlassian.net',
        JIRA_USER_EMAIL: 'qa@example.com',
        CDA_CURL: mockCurl,
      },
      cwd,
    )
    const combined = `${result.stdout}${result.stderr}`
    expect(result.status).not.toBe(0)
    expect(combined).toContain('errorMessages')
    expect(combined).toContain('You do not have permission to attach files to this issue.')
    expect(combined).not.toContain(SECRET)
    expect(combined).not.toMatch(/JIRA_API_TOKEN/)
  })

  it('uploads colliding basenames with distinct filename= fields', { timeout: 65000 }, () => {
    const cwd = makeWorkspace()
    mkdirSync(join(cwd, 'customer-env'), { recursive: true })
    mkdirSync(join(cwd, 'inhouse'), { recursive: true })
    writeFileSync(join(cwd, 'customer-env', 'shot.png'), 'png')
    writeFileSync(join(cwd, 'inhouse', 'shot.png'), 'png')
    const formLog = join(cwd, 'form-args.txt')
    const mockCurl = writeMockCurl(cwd, { recordFormFile: formLog })
    const result = runScript(
      [
        '--issue', 'BCFR-5960',
        '--findings', 'root-cause.md',
        '--file', 'customer-env/shot.png',
        '--file', 'inhouse/shot.png',
      ],
      {
        JIRA_API_TOKEN: SECRET,
        JIRA_BASE_URL: 'https://example.atlassian.net',
        JIRA_USER_EMAIL: 'qa@example.com',
        CDA_CURL: mockCurl,
      },
      cwd,
    )
    expect(result.status).toBe(0)
    const formArgs = readFileSync(formLog, 'utf8')
    expect(formArgs).toContain('filename=customer-env-shot.png')
    expect(formArgs).toContain('filename=inhouse-shot.png')
    expect(`${result.stdout}${result.stderr}`).not.toContain(SECRET)
  })
})
