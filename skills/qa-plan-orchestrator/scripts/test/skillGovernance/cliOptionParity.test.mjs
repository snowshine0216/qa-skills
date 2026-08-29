// CLI/documentation parity: every option run.sh prints must be documented
// (drift-remediation plan §1.1/§5).
//
// SKILL.md's Arguments section documented 5 of the 10 supported options. The
// undocumented ones were not cosmetic: --feature-type is the ONLY channel for
// the ask-once feature decision (a feature without one halts at exit 5), and
// --allow-provisional-ux is the only escape from the UX-evidence gate. An
// operator hitting either halt could not discover the flag that resolves it
// from the operator contract.
//
// Direction is deliberate: everything --help prints must be documented. The
// reverse is not asserted, because SKILL.md legitimately documents --help/-h
// themselves, which usage() does not list in its own output.

import { describe, it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repoRoot } from '../../../../../test-support/testRoots.mjs'
import { BASH_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const REPO_ROOT = repoRoot()
const SKILL_ROOT = join(REPO_ROOT, 'skills', 'qa-plan-orchestrator')
const SKILL_MD = readFileSync(join(SKILL_ROOT, 'SKILL.md'), 'utf8')

function helpText() {
  const r = spawnSync('bash', [join(SKILL_ROOT, 'scripts', 'run.sh'), '--help'], {
    timeout: BASH_TIMEOUT_MS,
    cwd: REPO_ROOT,
    encoding: 'utf8',
  })
  // status 11 means nvm refused to load because npm_config_prefix leaked in —
  // see test-setup/npm-prefix-isolation.mjs. Surface that rather than reporting
  // it as a documentation failure.
  expect(r.status, `run.sh --help exited ${r.status}: ${r.stderr}`).toBe(0)
  return r.stdout
}

const HELP = helpText()

/** Long options printed by --help, deduplicated and sorted. */
function optionsIn(text) {
  return [...new Set([...text.matchAll(/(--[a-z][a-z0-9-]*)/g)].map((m) => m[1]))].sort()
}

const HELP_OPTIONS = optionsIn(HELP)

describe('run.sh --help', () => {
  it('exits 0 and prints both the pipeline and refine usage lines', () => {
    expect(HELP).toMatch(/Usage:/)
    expect(HELP).toMatch(/<ISSUE_KEY>/)
    expect(HELP).toMatch(/--refine/)
  })

  it('advertises the full option surface (guard is not vacuous)', () => {
    expect(HELP_OPTIONS.length).toBeGreaterThanOrEqual(8)
    for (const required of ['--dry-run', '--resume', '--no-xf-audit', '--confluence-url',
      '--figma-url', '--feature-type', '--allow-provisional-ux', '--execution-gate-assignments-file', '--refine']) {
      expect(HELP_OPTIONS, `run.sh --help no longer prints ${required}`).toContain(required)
    }
  })
})

// Options the ARGUMENT PARSER accepts, read straight out of run.sh's `case`
// arms. --help only shows what usage() chose to print, so a flag wired into the
// parser but never added to usage() is invisible to a --help-only guard — and
// that is the likelier drift direction, since the parser is what you edit to add
// a flag.
function parserOptions(script) {
  const opts = new Set()
  for (const m of script.matchAll(/^\s*(--[a-z][a-z0-9-]*)\)/gm)) opts.add(m[1])
  return [...opts].sort()
}

const PARSER_OPTIONS = parserOptions(readFileSync(join(SKILL_ROOT, 'scripts', 'run.sh'), 'utf8'))

describe('run.sh argument parser', () => {
  it('exposes a plausible set of options (parser scan is not vacuous)', () => {
    expect(PARSER_OPTIONS.length).toBeGreaterThanOrEqual(6)
    expect(PARSER_OPTIONS).toContain('--feature-type')
  })

  it('every option the parser accepts is documented in SKILL.md', () => {
    const undocumented = PARSER_OPTIONS.filter((opt) => !SKILL_MD.includes(opt))
    expect(undocumented).toEqual([])
  })

  it('every option the parser accepts is also advertised by --help', () => {
    // Otherwise an operator can only discover the flag by reading the source.
    const unadvertised = PARSER_OPTIONS.filter((opt) => !HELP_OPTIONS.includes(opt))
    expect(unadvertised).toEqual([])
  })

  it('accepts the execution-gate assignments input flag', () => {
    expect(PARSER_OPTIONS).toContain('--execution-gate-assignments-file')
  })
})

describe('SKILL.md documents every option run.sh prints', () => {
  it('has no undocumented options', () => {
    const undocumented = HELP_OPTIONS.filter((opt) => !SKILL_MD.includes(opt))
    expect(undocumented).toEqual([])
  })

  it('documents each option in the Arguments section, not merely in a code block', () => {
    // A flag mentioned only inside a copy-pasteable command is not an
    // explanation. Each must appear as a backticked term in prose too.
    const undescribed = HELP_OPTIONS.filter((opt) => !new RegExp(`\`${opt}[ \`]`).test(SKILL_MD))
    expect(undescribed).toEqual([])
  })

  it('does not advertise --generator comprehensive as unstamped once-recovery', () => {
    expect(HELP).not.toMatch(/pass --generator comprehensive once/i)
    expect(HELP).not.toMatch(/until --generator comprehensive once/i)
    expect(SKILL_MD).not.toMatch(/pass `--generator comprehensive` once/)
    expect(SKILL_MD).not.toMatch(/until `--generator comprehensive` once/)
  })

})

function orchestratorLoopSection(markdown) {
  const start = markdown.indexOf('\n## Orchestrator Loop\n')
  expect(start).toBeGreaterThan(-1)
  const fromHeading = markdown.slice(start + 1)
  const next = fromHeading.search(/\n## /)
  return next === -1 ? fromHeading : fromHeading.slice(0, next)
}

describe('SKILL.md Orchestrator Loop', () => {
  const loop = orchestratorLoopSection(SKILL_MD)

  it('documents the run.sh / --resume / SPAWN_MANIFEST: loop', () => {
    expect(loop).toMatch(/run\.sh/)
    expect(loop).toContain('--resume')
    expect(loop).toContain('SPAWN_MANIFEST:')
  })

  it('does not document recorded Dynamic-template-v5 verbs as operator commands', () => {
    expect(loop).not.toMatch(/`next`/)
    expect(loop).not.toMatch(/`complete`/)
    expect(loop).not.toMatch(/`verify`/)
    expect(loop).not.toContain('run.mjs')
  })
})
