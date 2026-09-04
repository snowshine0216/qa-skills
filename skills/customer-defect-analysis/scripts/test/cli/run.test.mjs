import { mkdirSync, mkdtempSync, rmSync, existsSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { afterEach, describe, expect, it } from 'vitest'
import { BASH_TIMEOUT_MS, SMALL_BINARY_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { baseLedger } from '../causation/fixtures.mjs'
import { reproducedCommentDraft } from '../draft/comment-draft.mjs'

const SCRIPT = fileURLToPath(new URL('../../run.sh', import.meta.url))
const SKILL_MD = fileURLToPath(new URL('../../../SKILL.md', import.meta.url))
const INSPECT_MD = fileURLToPath(new URL('../../../references/inspect.md', import.meta.url))
const PUBLISH_MD = fileURLToPath(new URL('../../../references/publish.md', import.meta.url))
const REPRODUCE_MD = fileURLToPath(new URL('../../../references/reproduce.md', import.meta.url))
const COMMENT_TEMPLATE = fileURLToPath(new URL('../../../templates/jira-comment-draft.md', import.meta.url))
const temps = []

function tempDir() {
  const dir = mkdtempSync(join(tmpdir(), 'cda-run-'))
  temps.push(dir)
  return dir
}

function run(args, envExtra = {}) {
  return spawnSync('bash', [SCRIPT, ...args], {
    encoding: 'utf8',
    timeout: BASH_TIMEOUT_MS,
    env: { ...process.env, ...envExtra },
  })
}

function runInit(args, envExtra = {}) {
  return spawnSync('bash', [SCRIPT, ...args], {
    encoding: 'utf8',
    timeout: SMALL_BINARY_TIMEOUT_MS,
    env: { ...process.env, ...envExtra },
  })
}

afterEach(() => {
  while (temps.length > 0) {
    rmSync(temps.pop(), { recursive: true, force: true })
  }
})

describe('run.sh', () => {
  it('prints skill name and init/publish usage on --help and exits 0', { timeout: 65000 }, () => {
    const result = run(['--help'])
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('customer-defect-analysis')
    expect(result.stdout).toMatch(/init <ISSUE_KEY>/)
    expect(result.stdout).toMatch(/publish/)
    expect(result.stdout).toContain('analysis/repro.md')
    expect(result.stdout).toContain('analysis/jira-comment.md')
  })

  it('prints usage and exits 1 when given no args', { timeout: 65000 }, () => {
    const result = run([])
    expect(result.status).toBe(1)
    expect(`${result.stdout}${result.stderr}`).toContain('customer-defect-analysis')
  })

  it('init creates the workspace directories including analysis/network and prints the path', { timeout: 65000 }, () => {
    const outputRoot = tempDir()
    const result = run(['init', 'BCFR-5960'], { CDA_OUTPUT_ROOT: outputRoot })
    const workspace = join(outputRoot, 'BCFR-5960')
    expect(result.status).toBe(0)
    expect(result.stdout).toContain(workspace)
    expect(existsSync(join(workspace, 'customer-env'))).toBe(true)
    expect(existsSync(join(workspace, 'inhouse'))).toBe(true)
    expect(existsSync(join(workspace, 'analysis'))).toBe(true)
    expect(existsSync(join(workspace, 'analysis/network'))).toBe(true)
    expect(existsSync(join(workspace, 'analysis/console'))).toBe(true)
    expect(existsSync(join(workspace, 'ticket/attachments'))).toBe(true)
    expect(existsSync(join(workspace, 'ticket/related'))).toBe(true)
    expect(existsSync(join(workspace, 'ticket/related-objects'))).toBe(true)
    expect(existsSync(join(workspace, 'jira-upload'))).toBe(true)
    expect(existsSync(join(workspace, 'analysis/complaint-contract.json'))).toBe(true)
    expect(existsSync(join(workspace, 'analysis/complaint-lock.json'))).toBe(true)
    expect(existsSync(join(workspace, 'analysis/evidence-layers.json'))).toBe(true)
    expect(existsSync(join(workspace, 'analysis/reproduction-equivalence.json'))).toBe(true)
    expect(readFileSync(join(workspace, 'analysis/jira-comment.md'), 'utf8'))
      .toBe(readFileSync(COMMENT_TEMPLATE, 'utf8'))
    expect(JSON.parse(readFileSync(join(workspace, 'analysis/causation.json'), 'utf8')).schemaVersion).toBe(2)
    expect(existsSync(join(workspace, 'analysis/intake-decision.json'))).toBe(true)
    expect(existsSync(join(workspace, 'analysis/attachment-review.json'))).toBe(true)
    expect(existsSync(join(workspace, 'analysis/team-routing.json'))).toBe(true)
  })

  it('init preserves an existing Jira-comment draft', { timeout: 65000 }, () => {
    const outputRoot = tempDir()
    const workspace = join(outputRoot, 'BCFR-5960')
    expect(runInit(['init', 'BCFR-5960'], { CDA_OUTPUT_ROOT: outputRoot }).status).toBe(0)
    writeFileSync(join(workspace, 'analysis/jira-comment.md'), '# User draft\n')

    expect(runInit(['init', 'BCFR-5960'], { CDA_OUTPUT_ROOT: outputRoot }).status).toBe(0)
    expect(readFileSync(join(workspace, 'analysis/jira-comment.md'), 'utf8')).toBe('# User draft\n')
  })

  it('does not convert an existing legacy workspace into v2 on re-init', { timeout: 65000 }, () => {
    const outputRoot = tempDir()
    const workspace = join(outputRoot, 'BCFR-5960')
    mkdirSync(join(workspace, 'analysis'), { recursive: true })
    writeFileSync(join(workspace, 'analysis', 'jira-comment.md'), '# Legacy draft\n')
    expect(runInit(['init', 'BCFR-5960'], { CDA_OUTPUT_ROOT: outputRoot }).status).toBe(0)
    expect(existsSync(join(workspace, 'analysis', 'workflow-schema.json'))).toBe(false)
    expect(existsSync(join(workspace, 'analysis', 'causation.json'))).toBe(false)
    expect(existsSync(join(workspace, 'analysis', 'complaint-lock.json'))).toBe(false)
  })

  it('init preserves existing v2 workflow artifacts', { timeout: 65000 }, () => {
    const outputRoot = tempDir()
    const workspace = join(outputRoot, 'BCFR-5960')
    expect(runInit(['init', 'BCFR-5960'], { CDA_OUTPUT_ROOT: outputRoot }).status).toBe(0)
    writeFileSync(join(workspace, 'analysis/intake-decision.json'), '{"mode":"artifact-only","user":true}\n')
    expect(runInit(['init', 'BCFR-5960'], { CDA_OUTPUT_ROOT: outputRoot }).status).toBe(0)
    expect(readFileSync(join(workspace, 'analysis/intake-decision.json'), 'utf8')).toContain('"user":true')
  })

  it('re-init does not overwrite a user-edited complaint contract', { timeout: 65000 }, () => {
    const outputRoot = tempDir()
    const workspace = join(outputRoot, 'BCFR-5960')
    expect(runInit(['init', 'BCFR-5960'], { CDA_OUTPUT_ROOT: outputRoot }).status).toBe(0)
    writeFileSync(join(workspace, 'analysis/complaint-contract.json'), '{"schemaVersion":1,"user":true}\n')
    expect(runInit(['init', 'BCFR-5960'], { CDA_OUTPUT_ROOT: outputRoot }).status).toBe(0)
    expect(readFileSync(join(workspace, 'analysis/complaint-contract.json'), 'utf8'))
      .toBe('{"schemaVersion":1,"user":true}\n')
  })

  it('re-init does not overwrite a user-edited complaint lock', { timeout: 65000 }, () => {
    const outputRoot = tempDir()
    const workspace = join(outputRoot, 'BCFR-5960')
    expect(runInit(['init', 'BCFR-5960'], { CDA_OUTPUT_ROOT: outputRoot }).status).toBe(0)
    writeFileSync(join(workspace, 'analysis/complaint-lock.json'), '{"schemaVersion":1,"user":true}\n')
    expect(runInit(['init', 'BCFR-5960'], { CDA_OUTPUT_ROOT: outputRoot }).status).toBe(0)
    expect(readFileSync(join(workspace, 'analysis/complaint-lock.json'), 'utf8'))
      .toBe('{"schemaVersion":1,"user":true}\n')
  })

  it('idempotently backfills an interrupted v2 initialization without overwriting user content', { timeout: 65000 }, () => {
    const outputRoot = tempDir()
    const workspace = join(outputRoot, 'BCFR-5960')
    expect(runInit(['init', 'BCFR-5960'], { CDA_OUTPUT_ROOT: outputRoot }).status).toBe(0)
    writeFileSync(join(workspace, 'analysis', 'intake-decision.json'), '{"user":true}\n')
    rmSync(join(workspace, 'analysis', 'team-routing.json'))
    rmSync(join(workspace, 'analysis', 'causation.json'))

    expect(runInit(['init', 'BCFR-5960'], { CDA_OUTPUT_ROOT: outputRoot }).status).toBe(0)
    expect(readFileSync(join(workspace, 'analysis', 'intake-decision.json'), 'utf8')).toBe('{"user":true}\n')
    expect(existsSync(join(workspace, 'analysis', 'team-routing.json'))).toBe(true)
    expect(JSON.parse(readFileSync(join(workspace, 'analysis', 'causation.json'), 'utf8')).schemaVersion).toBe(2)
  })

  it('recognizes a marked partial v2 initialization while leaving an unmarked legacy workspace unchanged', { timeout: 65000 }, () => {
    const outputRoot = tempDir()
    const partial = join(outputRoot, 'BCFR-5960')
    mkdirSync(join(partial, 'analysis'), { recursive: true })
    writeFileSync(join(partial, 'analysis', '.cda-v2-init'), '2\n')
    const legacy = join(outputRoot, 'BCFR-5961')
    mkdirSync(join(legacy, 'analysis'), { recursive: true })
    writeFileSync(join(legacy, 'analysis', 'jira-comment.md'), '# Legacy draft\n')

    expect(runInit(['init', 'BCFR-5960'], { CDA_OUTPUT_ROOT: outputRoot }).status).toBe(0)
    expect(existsSync(join(partial, 'analysis', 'workflow-schema.json'))).toBe(true)
    expect(runInit(['init', 'BCFR-5961'], { CDA_OUTPUT_ROOT: outputRoot }).status).toBe(0)
    expect(existsSync(join(legacy, 'analysis', 'workflow-schema.json'))).toBe(false)
  })

  it('recovers a directory-only partial new initialization from its parent intent without converting legacy content', { timeout: 65000 }, () => {
    const outputRoot = tempDir()
    const partial = join(outputRoot, 'BCFR-5960')
    mkdirSync(partial, { recursive: true })
    writeFileSync(join(outputRoot, '.BCFR-5960.cda-v2-init'), '2\n')
    const legacy = join(outputRoot, 'BCFR-5961')
    mkdirSync(join(legacy, 'analysis'), { recursive: true })
    writeFileSync(join(legacy, 'analysis', 'jira-comment.md'), '# Legacy draft\n')

    expect(runInit(['init', 'BCFR-5960'], { CDA_OUTPUT_ROOT: outputRoot }).status).toBe(0)
    expect(existsSync(join(partial, 'analysis', 'workflow-schema.json'))).toBe(true)
    expect(existsSync(join(outputRoot, '.BCFR-5960.cda-v2-init'))).toBe(false)
    expect(runInit(['init', 'BCFR-5961'], { CDA_OUTPUT_ROOT: outputRoot }).status).toBe(0)
    expect(existsSync(join(legacy, 'analysis', 'workflow-schema.json'))).toBe(false)
  })

  it('init rejects a key that is not ABC-123', { timeout: 65000 }, () => {
    const outputRoot = tempDir()
    const result = run(['init', 'not-a-key'], { CDA_OUTPUT_ROOT: outputRoot })
    expect(result.status).toBe(1)
    expect(existsSync(join(outputRoot, 'not-a-key'))).toBe(false)
  })

  it('publish --dry-run delegates to attach-and-comment.sh', { timeout: 65000 }, () => {
    const workspace = tempDir()
    const analysisDir = join(workspace, 'analysis')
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
      const path = join(workspace, locator)
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(path, 'captured evidence')
    }
    writeFileSync(join(workspace, 'shot1.png'), 'png')
    const result = spawnSync(
      'bash',
      [SCRIPT, 'publish', '--issue', 'BCFR-5960', '--findings', 'analysis/root-cause.md', '--file', 'shot1.png', '--dry-run'],
      {
        cwd: workspace,
        encoding: 'utf8',
        timeout: BASH_TIMEOUT_MS,
        env: {
          ...process.env,
          JIRA_API_TOKEN: 'cda-run-secret-token-do-not-print',
          JIRA_BASE_URL: 'https://example.atlassian.net',
          JIRA_USER_EMAIL: 'qa@example.com',
        },
      },
    )
    const combined = `${result.stdout}${result.stderr}`
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('h2. BCFR-5960')
    expect(result.stdout).toContain('!shot1.png|thumbnail!')
    expect(combined).not.toContain('cda-run-secret-token-do-not-print')
  })

  it('SKILL.md names the intake routing, diagnosis, draft, and post stages', () => {
    const skill = readFileSync(SKILL_MD, 'utf8')
    const stage1 = skill.slice(skill.indexOf('### 1. Intake and mode routing'), skill.indexOf('### 2. Reproduce and diagnose'))
    const stage2 = skill.slice(skill.indexOf('### 2. Reproduce and diagnose'), skill.indexOf('### 3. Draft'))
    const stage3 = skill.slice(skill.indexOf('### 3. Draft'), skill.indexOf('### 4. Post'))
    expect(skill).toContain('### 1. Intake and mode routing')
    expect(skill).toContain('### 2. Reproduce and diagnose')
    expect(skill).toContain('### 3. Draft')
    expect(skill).toContain('### 4. Post')
    expect(skill).toContain('do not publish until')
    expect(skill).toContain('analysis/repro.md')
    expect(skill).toContain('analysis/jira-comment.md')
    expect(skill).toContain('analysis/network')
    expect(skill).not.toContain(['unless', 'the', 'user', 'forbids'].join(' '))
    expect(stage3).toMatch(/markdown/)
    expect(skill).toMatch(/--file/)
    expect(skill).toMatch(/append/i)
    expect(skill).toContain('!file|thumbnail!')
    expect(skill).toMatch(/do not put/i)
    expect(stage1).toMatch(/artifact-only/)
    expect(stage1).toMatch(/reproduce-and-diagnose/)
    expect(stage2).toMatch(/introducing PR/i)
    expect(stage2).toMatch(/explicit gap/)
    expect(skill).toMatch(/intake-decision\.json/)
    expect(skill).toMatch(/artifact-only/)
    expect(skill).toMatch(/reproduce-and-diagnose/)
    expect(skill).toMatch(/diagnosing-bugs/i)
    expect(skill).toMatch(/Recommended ownership/)
  })

  it('help exposes the approved intake, default environment, diagnosis, and approval boundaries', { timeout: 65000 }, () => {
    const result = run(['--help'])

    expect(result.stdout).toContain('tec-l-1183620')
    expect(result.stdout).toMatch(/every Jira attachment/i)
    expect(result.stdout).toContain('artifact-only')
    expect(result.stdout).toMatch(/inventory.*before.*creat/i)
    expect(result.stdout).toMatch(/network.*console/i)
    expect(result.stdout).toContain('failureLayer')
    expect(result.stdout).toMatch(/diagnosing-bugs.*diagnosis-only/i)
    expect(result.stdout).toMatch(/recommended team/i)
    expect(result.stdout).toMatch(/approve before publish/i)
  })

  it('inspect.md documents the playwright-cli capture recipe', () => {
    const inspect = readFileSync(INSPECT_MD, 'utf8')
    expect(inspect).toContain('taskProc')
    expect(inspect).toContain('page.on')
    expect(inspect).toContain('__cdaCaptures')
    expect(inspect).toContain('/api/dossiers/')
    expect(inspect).toContain('/api/documents/')
    expect(inspect).toContain('manipulations')
    expect(inspect).toContain('analysis/network')
    expect(inspect).toContain('defn.layouts')
    expect(inspect).toContain('--raw')
    expect(inspect).toContain('analysis/code-notes.md')
    expect(inspect).toMatch(/PLAYWRIGHT_CLI_SESSION|-s=/)
    expect(inspect).toContain('[REDACTED]')
    expect(inspect).toMatch(/[Aa]uthorization/)
    expect(inspect).toContain('capture.raw.json')
    expect(inspect).toMatch(/os\.remove|unlink|\brm /)
    expect(inspect).toContain('bodyError')
    expect(inspect).toMatch(/empty/i)
    expect(inspect).toMatch(/\bstop\b/i)
  })

  it('inspect.md documents the causation ledger fields consumed by publish preflight', () => {
    const inspect = readFileSync(INSPECT_MD, 'utf8')
    expect(inspect).toContain('analysis/causation.json')
    expect(inspect).toContain('parentDiffEvidence')
    expect(inspect).toContain('deployedEvidence')
    expect(inspect).toContain('propagationEvidence')
    expect(inspect).toContain('counterfactualEvidence')
    expect(inspect).toContain('persistence-output-consumer')
    expect(inspect).toMatch(/supported hypothesis[\s\S]{0,160}falsified alternative/i)
    expect(inspect).toMatch(/placeholder[\s\S]{0,120}(unknown|TBD|N\/A)/i)
  })

  it('reproduce.md points at inspect.md after a confirmed repro', () => {
    const reproduce = readFileSync(REPRODUCE_MD, 'utf8')
    expect(reproduce).toContain('inspect.md')
  })

  it('publish.md dry-runs the draft and waits for approve before live publish', () => {
    const publish = readFileSync(PUBLISH_MD, 'utf8')
    expect(publish).toContain('analysis/jira-comment.md')
    expect(publish).toContain('--dry-run')
    expect(publish).toMatch(/approve/)
    expect(publish).not.toContain(['If the user', 'forbids posting'].join(' '))
    expect(publish).not.toContain(['unless', 'the', 'user', 'forbids'].join(' '))
    expect(publish).toMatch(/markdown/)
    expect(publish).toMatch(/do not put|no thumbnail lines/i)
  })
})
