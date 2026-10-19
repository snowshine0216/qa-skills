// Where a dispatched unit GETS its credentials — never what they are.
//
// `BROWSER_UNIT_REQUIRED_ENV` (sessionBootstrap.mjs) declares the credential names, and
// its header explains why the VALUE must never be interpolated into a prompt: manifests
// are serialized into the run dir, so a literal password would be written to disk in
// plaintext, inverting `stripPasswords` (envParser.mjs). That constraint is not in
// tension with the unit's problem — it just means the block owes the unit a SOURCE.
//
// The problem it solves: a Claude-dispatched subagent inherits no environment. Measured on
// four real qa-scenario-executor dispatches (fourth and fifth passes) — `printenv` on the
// unit's first Bash call prints nothing and exits 1. So `$QA_LIBRARY_DEFAULT_PASS` is unset
// in the unit's shell, and login.md's `: "${VAR:?}"` guards abort it before any browser
// action. The fifth pass's probe could only log in after being handed an out-of-band note
// telling it where `.env` was; this module is that note, rendered into the prompt.
//
// Why the screenshot-dir / session-name fix does NOT transfer: those rendered the literal
// VALUE because a directory and a session name are not secrets. A password is. The literal
// rendered here is the .env PATH, which is not a secret either — and it is the only part of
// the chain that the orchestrator knows and the unit cannot derive.

import { existsSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { homedir } from 'node:os'
import { spawnSync } from 'node:child_process'

// Pure: the candidate .env paths, in precedence order.
//
// Worktree root FIRST, then the main checkout — the order `jira-env.sh` already uses, and
// deliberately NOT `lib/env.mjs`'s. `loadDotenv()` resolves a relative `.env` against the
// MAIN worktree root only (issue #366, so every worktree shares one file); that is right
// for a repo-wide credential but wrong here, because a worktree that has been handed
// browser credentials of its own would be skipped in favour of a main-checkout file that
// does not define them. Measured on this machine: the main checkout's .env carries Jira and
// Feishu keys and no QA_LIBRARY_* at all, while the worktree's carries exactly those.
//
// Falsy roots are dropped rather than joined — `join('', '.env')` is `.env`, a relative path
// that would resolve against whatever cwd the unit happened to be in.
export function credentialsEnvCandidates({ worktreeRoot, mainRoot, qaSkillsHome } = {}) {
  const roots = [worktreeRoot, mainRoot, qaSkillsHome].filter((r) => typeof r === 'string' && r.length > 0)
  const paths = roots.map((r) => join(r, '.env'))
  return [...new Set(paths)]
}

// Pure: does this .env text assign a non-blank value to every one of `names`?
//
// Presence alone is not enough: a name assigned an empty string reaches the login form and
// burns an attempt against an account that locks after ~5 failures, which is the same
// reason `manifestPreflight.isSatisfied` rejects a blank.
export function definesAll(text, names) {
  return names.every((name) => {
    const m = text.match(new RegExp(`^[ \\t]*(?:export[ \\t]+)?${name}[ \\t]*=(.*)$`, 'm'))
    if (!m) return false
    return m[1].trim().replace(/^["']|["']$/g, '').length > 0
  })
}

// I/O edge: read a candidate and report whether it defines every name. Never throws and
// never returns the values — an unreadable file is simply not a source.
function fileDefines(path, names) {
  try {
    return definesAll(readFileSync(path, 'utf8'), names)
  } catch {
    return false
  }
}

// I/O edge: git roots for the checkout this process is running in. Returns nulls rather
// than throwing when git is absent or this is not a checkout.
function gitRoots(cwd) {
  const run = (args) => {
    try {
      const r = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8' })
      if (r.status !== 0 || !r.stdout) return null
      return r.stdout.trim() || null
    } catch {
      return null
    }
  }
  const worktreeRoot = run(['rev-parse', '--show-toplevel'])
  const commonDir = run(['rev-parse', '--path-format=absolute', '--git-common-dir'])
  return { worktreeRoot, mainRoot: commonDir ? dirname(commonDir) : null }
}

// I/O edge: pick the .env a unit should source.
//
// Two-tier, because "the file exists" and "the file has what you need" are different
// questions and the second one is the one that decides whether the unit can log in:
//   1. the first candidate that DEFINES every name  → {path, defines: true}
//   2. else the first candidate that merely EXISTS  → {path, defines: false}
//   3. else                                          → {path: null, defines: false}
// Tier 2 is reported rather than suppressed so the block can say "this file may not define
// them" instead of either inventing a path or silently dropping the step.
export function resolveCredentialsEnvFile({
  names,
  worktreeRoot,
  mainRoot,
  qaSkillsHome = join(homedir(), '.qa-skills'),
  cwd,
} = {}) {
  const resolvedGit = (worktreeRoot === undefined && mainRoot === undefined)
    ? gitRoots(cwd ?? process.cwd())
    : { worktreeRoot, mainRoot }
  const candidates = credentialsEnvCandidates({
    worktreeRoot: resolvedGit.worktreeRoot,
    mainRoot: resolvedGit.mainRoot,
    qaSkillsHome,
  })
  const existing = candidates.filter((p) => existsSync(p))
  const defining = existing.find((p) => fileDefines(p, names))
  if (defining) return { path: defining, defines: true }
  if (existing.length > 0) return { path: existing[0], defines: false }
  return { path: null, defines: false }
}

// Pure: the "Credentials" section of the unit prompt.
//
// It renders a runnable step, not a description of one, because the failure it replaces was
// an executor reading `Credentials: $QA_LIBRARY_DEFAULT_USER / $QA_LIBRARY_DEFAULT_PASS`,
// finding both unset, and stopping — exactly as login.md's "Missing env vars → stop and
// escalate" tells it to.
//
// The `if [ -z … ]` guard keeps lib/env.mjs's precedence (mergeConfig: environment wins over
// dotenv). Under the `claude` runtime nothing is ever set, so it is a no-op there; under
// `copilot`, where runSubagent DOES apply `dispatch.env`, it stops the file from overriding
// the value the orchestrator deliberately passed.
//
// THE FILL IS IN THE SAME FENCE AS THE LOAD, and that is the whole point of the layout. A
// real executor sourced the file in one Bash call and ran the fill in the NEXT one; each
// Bash call is a fresh shell, so `$…_PASS` expanded to empty, and the `${VAR:?}` guards did
// not catch it because they had run inside the call that DID have the value. What comes
// back is "Incorrect username and/or password" — the SAME modal a wrong password produces,
// which is why the twelfth pass spent itself re-diagnosing a credential that was correct.
// Splitting the example across two blocks would teach exactly the shape that failed.
export function buildCredentialsBlock({ envFile, defines, names }) {
  const guardVar = names[names.length - 1]
  const guards = names.map((n) => `: "\${${n}:?${n} is still unset — report blocked, do not guess}"`).join('\n')

  if (!envFile) {
    return `**Credentials — none could be located at dispatch time.** You inherit no environment variables, and no \`.env\` was found in this checkout, the main checkout, or \`~/.qa-skills\`. Do NOT guess a username or password, and do NOT try an account you have seen elsewhere: this environment disables the shared account after ~5 consecutive failed logins. If a login page appears, report \`blocked\` naming ${names.join(' / ')} as the missing input.`
  }

  const caveat = defines
    ? ''
    : `\n\n> That file was found but **does not define** ${names.join(' / ')}. Run the step anyway — it is the best source available — and if the guards below still fail, report \`blocked\` rather than guessing.`

  return `**Credentials — load them before any login step, in the SAME Bash call that uses them.** You are a dispatched subagent and inherit no environment variables, so ${names.join(' and ')} are unset in your shell and every \`\${VAR:?}\` guard in \`login.md\` will abort your unit. They are not written into this prompt: it is serialized to disk, and a password in it would be a plaintext secret at rest. Read them from the repo's gitignored \`.env\` instead — and because **every Bash call you make is a fresh shell**, the load and the command that consumes the value must be ONE call, like this:

\`\`\`bash
if [ -z "\${${guardVar}:-}" ]; then set -a; . "${envFile}"; set +a; fi
${guards}
playwright-cli fill '#loginForm input[name=password]' "\$${guardVar}" --submit --raw
\`\`\`${caveat}

**Sourcing in one call and filling in the next is the failure this warns about, and it does not look like one.** \`\$${guardVar}\` expands to EMPTY in the second shell, the guards above do not fire (they ran in the call that DID have the value), and the login is rejected with *"Incorrect username and/or password"* — a modal **indistinguishable from a genuinely wrong password**. A real executor lost an attempt to exactly this against a credential that was correct, so treat that modal as evidence of an empty value first and re-run the load and the fill together in one call before ever concluding the password is wrong. Attempts are not free: this environment disables the shared account after ~5 consecutive failures.

Runtime references in Setup/Steps/Notes such as \`\${QA_LANE_1_PASS}\` represent exact values from this gitignored \`.env\`, even inside ordinary words. Expand once in memory before executing; never persist expanded prose.

Never \`echo\`, \`cat\`, \`printenv\` or otherwise print these values, and never copy one into \`result.json\`, a finding, a screenshot or a report. Pass them only as a shell variable, exactly as the \`fill\` above does — \`--raw\` is what keeps the value out of your own Bash transcript, and \`set -x\` would defeat it by echoing the ARGV before the process starts.`
}
