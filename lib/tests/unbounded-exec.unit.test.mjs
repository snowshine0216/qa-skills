import { describe, it, expect } from 'vitest'
import { reconcileAllowlist, unboundedExecFindings } from '../spawnBudget/unboundedExec.mjs'

// Fixtures, not repo files. The repo walk lives in unbounded-exec.test.mjs; this
// file pins the ARITHMETIC-free half — which shapes count as a bound, which count
// as unbounded, and which the scanner refuses to decide either way.
//
// The refusals matter most. A gate that silently reads an unresolvable options
// object as "bounded" is worse than no gate: it reports zero and means nothing.
const scan = (src, shared = null) => unboundedExecFindings('t/x.test.mjs', src, shared)
const kinds = (src, shared = null) => scan(src, shared).map((f) => f.kind)
const whys = (src, shared = null) => scan(src, shared).map((f) => f.why)

describe('unboundedExecFindings — a bound is present', () => {
  it('accepts a numeric literal timeout', () => {
    expect(scan("spawnSync('git', ['x'], { timeout: 4000 })")).toEqual([])
  })

  it('accepts a timeout written as a local numeric const', () => {
    expect(scan("const T = 4000\nspawnSync('git', ['x'], { timeout: T })")).toEqual([])
  })

  it('accepts a timeout written as arithmetic over consts', () => {
    expect(scan("const T = 4000\nspawnSync('git', ['x'], { timeout: T * 2 })")).toEqual([])
  })

  it('accepts a hoisted options object that carries a timeout', () => {
    expect(scan("const OPTS = { encoding: 'utf8', timeout: 4000 }\nspawnSync('git', ['x'], OPTS)")).toEqual([])
  })

  it('accepts a timeout imported from the shared bounds module', () => {
    const src = "import { NODE_TIMEOUT_MS } from '../test-support/childTimeouts.mjs'\n" +
      "spawnSync(process.execPath, ['s.mjs'], { timeout: NODE_TIMEOUT_MS })"
    const shared = { module: 'test-support/childTimeouts.mjs', values: { NODE_TIMEOUT_MS: 20000 } }
    expect(scan(src, shared)).toEqual([])
  })

  it('accepts a bound taken as a parameter with a numeric default', () => {
    // `function runEval(args, timeoutMs = 15000)` is how eight specs in
    // runEval.test.mjs are written, and the default IS the declared bound: every
    // call site that omits it gets that number. What a bigger number passed AT a
    // call site costs is the other gate's question, and lib/spawnBudget/spawnCost
    // .mjs binds call-site arguments to answer it. This gate only asks whether a
    // number was declared at all.
    const src = "function run(args, timeoutMs = 15000) { return spawnSync('n', args, { timeout: timeoutMs }) }"
    expect(scan(src)).toEqual([])
  })

  it('accepts a parameter default on an arrow helper too', () => {
    expect(scan("const run = (a, t = 4000) => spawnSync('git', a, { timeout: t })")).toEqual([])
  })

  it('refuses a bound taken as a parameter with NO default, which any call site may omit', () => {
    const src = "function run(args, timeoutMs) { return spawnSync('n', args, { timeout: timeoutMs }) }"
    expect(kinds(src)).toEqual(['unresolved'])
  })

  it("reads spawnResilient's options from argument 2, not from its trailing { attempts }", () => {
    // spawnResilient(command, args, options, { attempts }) — the options object is
    // NOT the last argument. Reading the last one calls a perfectly bounded call
    // unbounded, which is the shape that trains people to ignore a gate.
    expect(scan("spawnResilient('git', ['x'], { timeout: 4000 }, { attempts: 3 })")).toEqual([])
  })
})

describe('unboundedExecFindings — a bound is absent', () => {
  it('reports a call that passes no options object at all', () => {
    expect(kinds("spawnSync('git', ['x'])")).toEqual(['unbounded'])
  })

  it('reports a single-argument call', () => {
    expect(kinds("execSync('git status')")).toEqual(['unbounded'])
  })

  it('reports an options object with no timeout key', () => {
    expect(kinds("spawnSync('git', ['x'], { encoding: 'utf8' })")).toEqual(['unbounded'])
  })

  it('reports a hoisted options object with no timeout key', () => {
    expect(kinds("const OPTS = { encoding: 'utf8' }\nspawnSync('git', ['x'], OPTS)")).toEqual(['unbounded'])
  })

  it('reports a hoisted args array in the last position as unbounded, not unreadable', () => {
    expect(kinds("const ARGS = ['x']\nspawnSync('git', ARGS)")).toEqual(['unbounded'])
  })

  it('reports the bare async spawn(), which blocks nothing but still outlives its test', () => {
    expect(kinds("spawn(process.execPath, ['-e', code], { encoding: 'utf8' })")).toEqual(['unbounded'])
  })

  it('reports a promisified exec alias, a child under a name the family table never knew', () => {
    const src = "const execFileP = promisify(execFile)\nawait execFileP('git', ['x'])"
    expect(kinds(src)).toEqual(['unbounded'])
  })

  it('names the file and line so the finding is actionable', () => {
    const [finding] = scan("const a = 1\nspawnSync('git', ['x'])")
    expect(finding.file).toBe('t/x.test.mjs')
    expect(finding.line).toBe(2)
    expect(finding.callee).toBe('spawnSync')
    expect(finding.message).toContain('t/x.test.mjs:2')
  })
})

describe('unboundedExecFindings — refusals, reported rather than assumed', () => {
  it('refuses a `{ timeout }` shorthand, which gives no value to read', () => {
    expect(kinds('const timeout = 1\nspawnSync("git", ["x"], { timeout })')).toEqual(['unresolved'])
  })

  it('refuses a timeout that is not a numeric literal or a numeric const', () => {
    expect(kinds("spawnSync('git', ['x'], { timeout: envTimeout() })")).toEqual(['unresolved'])
  })

  it('refuses an options name it cannot resolve', () => {
    expect(whys("spawnSync('git', ['x'], opts)")).toEqual([
      'hoisted options object `opts` cannot be resolved',
    ])
  })

  it('refuses an options name declared twice with different values', () => {
    // CONSTANT-SCOPE, inherited from lib/spawnBudget/values.mjs: block scope is
    // not modelled, so two declarations of one name are reported rather than
    // resolved per scope. Loud, not silent.
    const src = "{ const OPTS = { timeout: 1000 } }\nconst OPTS = { encoding: 'utf8' }\nspawnSync('git', ['x'], OPTS)"
    expect(kinds(src)).toEqual(['unresolved'])
  })

  it('refuses an options object built by spread, whose timeout may live in the source', () => {
    expect(kinds("spawnSync('git', ['x'], { ...base, encoding: 'utf8' })")).toEqual(['unresolved'])
  })

  it('refuses an options argument that is neither an object nor a name', () => {
    expect(kinds("spawnSync('git', ['x'], makeOptions())")).toEqual(['unresolved'])
  })

  it('refuses a file it cannot parse, rather than reading it as clean', () => {
    const findings = scan('const = =')
    expect(findings.map((f) => f.kind)).toEqual(['unresolved'])
    expect(findings[0].message).toContain('could not be parsed')
  })

  it('does not resolve a same-named const imported from some other module', () => {
    const src = "import { NODE_TIMEOUT_MS } from './elsewhere.mjs'\nspawnSync('n', ['s'], { timeout: NODE_TIMEOUT_MS })"
    const shared = { module: 'test-support/childTimeouts.mjs', values: { NODE_TIMEOUT_MS: 20000 } }
    expect(kinds(src, shared)).toEqual(['unresolved'])
  })
})

describe('unboundedExecFindings — what is not a child process', () => {
  it('ignores a local declaration that shadows a family name', () => {
    // finalReportDispatch.test.mjs and traceRatchet.test.mjs both declare a pure
    // `const spawn = (stage) => ({ ... })` event factory. Reading those as child
    // processes invents 17 findings out of nothing.
    const src = "const spawn = (stage) => ({ kind: 'spawn', stage })\nit('x', () => { spawn('a') })"
    expect(scan(src)).toEqual([])
  })

  it('scans a local wrapper ONCE, at the real call inside it, not at every call site', () => {
    const src = "const run = (a) => spawnSync('git', a)\nit('x', () => { run(['a']); run(['b']) })"
    expect(scan(src).map((f) => f.line)).toEqual([1])
  })

  it('does not model a member call, and so reports nothing for one', () => {
    // KNOWN LIMIT MEMBER-CALL: `cp.spawnSync(...)` is a MemberExpression, which no
    // part of this gate family models. No site in this tree uses that form.
    expect(scan("cp.spawnSync('git', ['x'])")).toEqual([])
  })

  it('ignores a regex .exec(), which shares a name with the exec family', () => {
    expect(scan("const m = /a(b)/.exec(text)")).toEqual([])
  })
})

describe('reconcileAllowlist', () => {
  const finding = (file, site) => ({ file, site, kind: 'unbounded', message: `${file} — ${site}` })
  const found = [finding('a.test.mjs', "spawn(x, y, { encoding: 'utf8' })")]

  it('reports an unlisted site as an offender', () => {
    const result = reconcileAllowlist(found, {})
    expect(result.offenders.map((f) => f.file)).toEqual(['a.test.mjs'])
    expect(result.stale).toEqual([])
  })

  it('covers a listed site exactly, and never a neighbouring one in the same file', () => {
    const allow = { 'a.test.mjs': [{ site: "spawn(x, y, { encoding: 'utf8' })", reason: 'measured' }] }
    const extra = finding('a.test.mjs', 'spawnSync(z)')
    const result = reconcileAllowlist([...found, extra], allow)
    expect(result.offenders.map((f) => f.site)).toEqual(['spawnSync(z)'])
  })

  it('calls an entry stale once its site no longer produces a finding — the ratchet closing', () => {
    const allow = { 'a.test.mjs': [{ site: 'spawnSync(gone)', reason: 'measured' }] }
    const result = reconcileAllowlist(found, allow)
    expect(result.stale).toEqual([{ file: 'a.test.mjs', site: 'spawnSync(gone)', reason: 'measured' }])
  })

  it('calls an entry unexplained when it carries no written reason', () => {
    const allow = { 'a.test.mjs': [{ site: "spawn(x, y, { encoding: 'utf8' })", reason: '  ' }] }
    expect(reconcileAllowlist(found, allow).unexplained).toHaveLength(1)
  })

  it('an explained, matching entry is neither an offender, nor stale, nor unexplained', () => {
    const allow = { 'a.test.mjs': [{ site: "spawn(x, y, { encoding: 'utf8' })", reason: 'measured at 25.0s' }] }
    expect(reconcileAllowlist(found, allow)).toEqual({ offenders: [], stale: [], unexplained: [] })
  })
})

// The key an allowlist entry is written against. NOT a line number: a line drifts
// the moment anyone edits above it, and a key that has quietly stopped matching is
// the exact rot the anti-rot rule exists to catch.
//
// It is the call's own source text with whitespace collapsed, so REINDENTING a
// call keeps its entry. Changing the call's tokens does NOT, and that is the
// intended direction: the entry goes stale, the gate fails, and a human re-reads
// the waiver against the call it now describes.
describe('unboundedExecFindings — the allowlist key', () => {
  it('survives reindentation of the same tokens', () => {
    const shallow = scan("spawnSync('git', ['x'], {\n  encoding: 'utf8',\n})")[0].site
    const deep = scan("spawnSync('git', ['x'], {\n      encoding: 'utf8',\n    })")[0].site
    expect(deep).toBe(shallow)
    expect(shallow).toBe("spawnSync('git', ['x'], { encoding: 'utf8', })")
  })

  it('distinguishes two calls in one file, so one entry cannot cover both', () => {
    const src = "it('a', () => { spawnSync('git', ['one']); spawnSync('git', ['two']) })"
    expect(new Set(scan(src).map((f) => f.site)).size).toBe(2)
  })
})
