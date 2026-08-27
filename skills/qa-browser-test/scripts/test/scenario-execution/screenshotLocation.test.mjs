import { describe, it, expect } from 'vitest'
import { screenshotBlock } from '../../lib/scenario-execution/screenshotLocation.mjs'
import { scenarioOutputBlock } from '../../lib/scenario-execution/scenarioOutputContract.mjs'

const OWNER = '/checkout'
const RUN_DIR = '/runs/R'
const PREFIX = 'scenarios/scenario-01/screenshots'
const DIR = `${RUN_DIR}/${PREFIX}`

describe('screenshotBlock — the literal directory', () => {
  it('renders the absolute directory verbatim', () => {
    expect(screenshotBlock({ writeDir: `${OWNER}/.playwright-cli/scenario-01`, citationPrefix: PREFIX }))
      .toContain(`--filename="${OWNER}/.playwright-cli/scenario-01/001-login.png"`)
  })

  it('keeps shell metacharacters in a public unit id inert inside the quoted filename', () => {
    const writeDir = '/checkout/.playwright-cli/x"$(touch /tmp/pwn)`z\\q'
    const block = screenshotBlock({ writeDir, citationPrefix: PREFIX })
    expect(block).toContain('--filename="/checkout/.playwright-cli/x\\"\\$(touch /tmp/pwn)\\`z\\\\q/001-login.png"')
    expect(block).not.toContain('--filename="/checkout/.playwright-cli/x"$(touch')
  })

  it('still shows a 3-digit prefix example', () => {
    expect(screenshotBlock({ writeDir: `${OWNER}/.playwright-cli/scenario-01`, citationPrefix: PREFIX })).toContain('001-')
  })

  // The whole point of the change: a Claude-runtime dispatch never sets this var, because
  // the manifest's `openclaw.env` block has no channel to the subagent (SKILL.md forwards
  // `task` verbatim; the Agent tool takes no env). Measured 2026-07-30 on a real
  // qa-scenario-executor — `printenv` empty and exit 1 on its first Bash call AND a later
  // one. Naming the var again would re-introduce a promise nothing keeps.
  it('never names $QA_BROWSER_SCREENSHOT_DIR', () => {
    expect(screenshotBlock({ writeDir: `${OWNER}/.playwright-cli/scenario-01`, citationPrefix: PREFIX })).not.toContain('QA_BROWSER_SCREENSHOT_DIR')
  })

  // `cd ""` exits 0 and does NOT move — so with the var unset the old recipe left the
  // shell at the repo root, which is precisely the escape it was added to prevent.
  it('teaches no cd recipe and forbids relative filenames', () => {
    const block = screenshotBlock({ writeDir: `${OWNER}/.playwright-cli/scenario-01`, citationPrefix: PREFIX })
    expect(block).not.toMatch(/^cd /m)
    expect(block).toMatch(/relative/i)
  })

  it('requires an absolute directory rather than rendering an empty path', () => {
    expect(() => screenshotBlock()).toThrow(/writeDir/)
    expect(() => screenshotBlock({ writeDir: '', citationPrefix: PREFIX })).toThrow(/writeDir/)
  })

  it.each([undefined, '', null, 42, {}])(
    'fails closed for missing, empty, or non-string citationPrefix %j',
    (citationPrefix) => {
      expect(() => screenshotBlock({
        writeDir: `${OWNER}/.playwright-cli/scenario-01`, citationPrefix,
      })).toThrow(/citationPrefix/)
    },
  )
})

describe('screenshotBlock — the sandbox is named, not promised away', () => {
  const block = screenshotBlock({ writeDir: `${OWNER}/.playwright-cli/scenario-01`, citationPrefix: PREFIX })

  // The roots derive from the cwd of the process that OPENED the session, not from the
  // repo root and not from anything qa-browser-test can declare — so the block cannot
  // promise an arbitrary absolute path works, only teach the failure.
  it('omits the obsolete allowed-root/refusal novel', () => {
    expect(block).not.toContain('outside allowed roots')
    expect(block).not.toMatch(/OPENED the session/)
  })

  it('forbids masking the error', () => {
    expect(block).not.toContain('2>/dev/null')
  })

  // The sharpest thing the verification probes found, and confirmed directly against the
  // binary: a refused `--filename` prints the error, writes nothing, and EXITS 0. So the
  // usual shell reflexes — `|| fallback`, `set -e`, reading `$?` — every one of them reads
  // a refusal as a success, and the run goes on to cite a PNG that does not exist. The
  // block therefore has to teach an explicit file assert, not just "watch for the error".
  it('says the refusal exits 0 and makes the file assert mandatory', () => {
    expect(block).not.toMatch(/still exits 0/i)
    expect(block).not.toContain('test -f')
  })

  // Probe 3 followed the fallback verbatim and had to invent the destination directory:
  // nothing else in the prompt creates it (the Output section only mkdir -p's the
  // result.json parent, which is its parent only by accident of layout).
  it('creates the destination directory itself', () => {
    expect(block).not.toContain('mkdir -p')
  })

  it('gives a stage-then-move fallback the executor performs itself', () => {
    expect(block).not.toMatch(/\bmv\b/)
  })

  // The closing sentence already said "do NOT rely on the audit"; it now says why, which it
  // never did. Every clause is read off screenshotAuditor.mjs rather than assumed:
  // `.playwright-cli` is in neither ALLOWED_DIR_RE nor the run-dir stray list, so it is
  // never collected; `nextSequence` renumbers; `rewriteErrorScreenshots` is fed only the
  // `moves` map, which `sweepRepoRootStrays` never populates, so repo-root strays are
  // repaired nowhere and run-dir strays only inside `errors[]`; and the repo-root half is
  // skipped outright when `opts.parallel`.
  it('says why the audit sweep cannot be relied on, without overstating it', () => {
    expect(block).not.toMatch(/audit sweep/i)
    expect(block).not.toMatch(/renumber/i)
  })

  it('cites only the canonical run-relative basename', () => {
    expect(block).toContain(`${PREFIX}/001-login.png`)
    expect(block).not.toContain(`${RUN_DIR}/${PREFIX}`)
  })
})

// Anti-divergence guard, the same technique PR #532 used to kill the phantom
// `<runDir>/screenshots/<scenarioId>/`: two blocks in one prompt naming two different
// screenshot directories is how that defect survived. Pin them to one string.
describe('screenshotBlock agrees with scenarioOutputBlock', () => {
  it('keeps staging writes separate from canonical citations', () => {
    const output = scenarioOutputBlock({
      scenarioId: 'scenario-01',
      outputDir: RUN_DIR,
      errorCodes: ['OPERATION_ABSENT'],
      screenshotPathPrefix: PREFIX,
    })
    expect(output).toContain(`\`${PREFIX}/\``)
    expect(output).not.toContain(DIR)
    const block = screenshotBlock({ writeDir: `${OWNER}/.playwright-cli/scenario-01`, citationPrefix: PREFIX })
    expect(block).toContain(`${OWNER}/.playwright-cli/scenario-01`)
    expect(block).toContain(`${PREFIX}/001-login.png`)
  })
})
