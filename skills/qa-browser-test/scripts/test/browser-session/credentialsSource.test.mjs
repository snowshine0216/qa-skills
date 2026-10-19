import { describe, it, expect } from 'vitest'
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  credentialsEnvCandidates,
  resolveCredentialsEnvFile,
  buildCredentialsBlock,
} from '../../lib/browser-session/credentialsSource.mjs'

const NAMES = ['QA_LIBRARY_DEFAULT_USER', 'QA_LIBRARY_DEFAULT_PASS']

const tmp = () => mkdtempSync(join(tmpdir(), 'creds-src-'))

describe('credentialsEnvCandidates — pure ordering', () => {
  it('puts the CURRENT worktree root ahead of the main worktree root', () => {
    const got = credentialsEnvCandidates({
      worktreeRoot: '/wt',
      mainRoot: '/main',
      qaSkillsHome: '/home/.qa-skills',
    })
    expect(got).toEqual(['/wt/.env', '/main/.env', '/home/.qa-skills/.env'])
  })

  it('de-duplicates when the worktree IS the main checkout', () => {
    const got = credentialsEnvCandidates({
      worktreeRoot: '/repo',
      mainRoot: '/repo',
      qaSkillsHome: '/home/.qa-skills',
    })
    expect(got).toEqual(['/repo/.env', '/home/.qa-skills/.env'])
  })

  it('skips roots that could not be resolved rather than emitting "/.env"', () => {
    const got = credentialsEnvCandidates({
      worktreeRoot: null,
      mainRoot: '',
      qaSkillsHome: '/home/.qa-skills',
    })
    expect(got).toEqual(['/home/.qa-skills/.env'])
  })
})

describe('resolveCredentialsEnvFile — picks the file that actually DEFINES the names', () => {
  it('prefers a later candidate that defines every name over an earlier one that defines none', () => {
    const root = tmp()
    const wt = join(root, 'wt')
    const main = join(root, 'main')
    mkdirSync(wt); mkdirSync(main)
    // The worktree .env exists but carries unrelated keys — the shape on a machine
    // where the repo-wide .env holds Jira/Feishu creds and the browser creds live elsewhere.
    writeFileSync(join(wt, '.env'), 'JIRA_API_TOKEN=x\n')
    writeFileSync(join(main, '.env'), 'QA_LIBRARY_DEFAULT_USER=u\nQA_LIBRARY_DEFAULT_PASS=p\n')

    const got = resolveCredentialsEnvFile({
      names: NAMES,
      worktreeRoot: wt,
      mainRoot: main,
      qaSkillsHome: join(root, 'nope'),
    })
    expect(got).toEqual({ path: join(main, '.env'), defines: true })
  })

  it('prefers the WORKTREE file when both define the names', () => {
    const root = tmp()
    const wt = join(root, 'wt')
    const main = join(root, 'main')
    mkdirSync(wt); mkdirSync(main)
    const body = 'QA_LIBRARY_DEFAULT_USER=u\nQA_LIBRARY_DEFAULT_PASS=p\n'
    writeFileSync(join(wt, '.env'), body)
    writeFileSync(join(main, '.env'), body)

    const got = resolveCredentialsEnvFile({
      names: NAMES, worktreeRoot: wt, mainRoot: main, qaSkillsHome: join(root, 'nope'),
    })
    expect(got.path).toBe(join(wt, '.env'))
  })

  it('falls back to the first EXISTING file, flagged defines:false, when none defines the names', () => {
    const root = tmp()
    const wt = join(root, 'wt')
    mkdirSync(wt)
    writeFileSync(join(wt, '.env'), 'JIRA_API_TOKEN=x\n')

    const got = resolveCredentialsEnvFile({
      names: NAMES, worktreeRoot: wt, mainRoot: null, qaSkillsHome: join(root, 'nope'),
    })
    expect(got).toEqual({ path: join(wt, '.env'), defines: false })
  })

  it('returns a null path rather than inventing one when no .env exists anywhere', () => {
    const root = tmp()
    const got = resolveCredentialsEnvFile({
      names: NAMES,
      worktreeRoot: join(root, 'missing'),
      mainRoot: null,
      qaSkillsHome: join(root, 'nope'),
    })
    expect(got).toEqual({ path: null, defines: false })
  })

  it('a name present but BLANK does not count as defined — a blank password burns a login attempt', () => {
    const root = tmp()
    const wt = join(root, 'wt')
    mkdirSync(wt)
    writeFileSync(join(wt, '.env'), 'QA_LIBRARY_DEFAULT_USER=u\nQA_LIBRARY_DEFAULT_PASS=\n')

    const got = resolveCredentialsEnvFile({
      names: NAMES, worktreeRoot: wt, mainRoot: null, qaSkillsHome: join(root, 'nope'),
    })
    expect(got.defines).toBe(false)
  })

  it('never throws when the resolver is handed nothing at all', () => {
    expect(() => resolveCredentialsEnvFile({ names: NAMES, worktreeRoot: null, mainRoot: null, qaSkillsHome: null })).not.toThrow()
  })
})

describe('buildCredentialsBlock — names the SOURCE, never the value', () => {
  const BLOCK = buildCredentialsBlock({ envFile: '/repo/.env', defines: true, names: NAMES })

  it('explains lossless runtime references in mutable plan prose', () => {
    expect(BLOCK).toContain('Runtime references in Setup/Steps/Notes')
    expect(BLOCK).toContain('${QA_LANE_1_PASS}')
    expect(BLOCK).toContain('even inside ordinary words')
    expect(BLOCK).toContain('Expand once in memory')
    expect(BLOCK).toContain('never persist expanded prose')
  })

  it('renders the resolved .env path as a literal', () => {
    expect(BLOCK).toContain('/repo/.env')
  })

  it('renders a runnable load step, not a description of one', () => {
    expect(BLOCK).toMatch(/set -a; \. "\/repo\/\.env"; set \+a/)
  })

  it('does not clobber a value already present in the environment', () => {
    // env-wins-over-dotenv is lib/env.mjs's documented precedence (mergeConfig).
    expect(BLOCK).toMatch(/if \[ -z "\$\{QA_LIBRARY_DEFAULT_PASS:-\}" \]/)
  })

  it('names every required var', () => {
    for (const n of NAMES) expect(BLOCK).toContain(n)
  })

  it('tells the unit it has NO environment, which is why the step exists', () => {
    expect(BLOCK).toMatch(/inherits no environment|no environment variables/i)
  })

  it('forbids echoing the value back out', () => {
    expect(BLOCK).toMatch(/never|do not/i)
    expect(BLOCK).toMatch(/echo|print/i)
  })

  it('carries NO interpolated secret — the block is built from names only', () => {
    const withSecret = buildCredentialsBlock({ envFile: '/repo/.env', defines: true, names: NAMES })
    expect(withSecret).not.toContain('hunter2')
  })

  it('says so plainly when no .env was found, instead of naming a path that does not exist', () => {
    const none = buildCredentialsBlock({ envFile: null, defines: false, names: NAMES })
    expect(none).not.toMatch(/\/\.env/)
    expect(none).toMatch(/blocked/i)
  })

  // A real executor sourced .env in one Bash call and ran `fill --submit` in the NEXT one.
  // Each Bash call is a fresh shell, so the password expanded to EMPTY and the login was
  // rejected — and the `${VAR:?}` guard never fired, because it ran inside the call that
  // DID have the value. The resulting "Incorrect username and/or password" modal is
  // indistinguishable from a genuinely wrong password, which is what sent an earlier pass
  // chasing a credential that was correct all along. The block must say this, not imply it.
  it('says the load and the commands that use it must be in the SAME Bash call', () => {
    expect(BLOCK).toMatch(/same Bash call/i)
  })

  it('warns that an empty password looks exactly like a wrong one', () => {
    expect(BLOCK).toMatch(/empty/i)
    expect(BLOCK).toMatch(/incorrect username|wrong password|indistinguishable/i)
  })

  it('warns when the resolved file exists but does not define the names', () => {
    const partial = buildCredentialsBlock({ envFile: '/repo/.env', defines: false, names: NAMES })
    expect(partial).toContain('/repo/.env')
    expect(partial).toMatch(/may not define|does not define/i)
  })
})
