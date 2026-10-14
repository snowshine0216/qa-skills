// Characterization: pipeline/cliArgs.mjs's parseArgs.
//
// Written BEFORE that function was decomposed and confirmed green against the
// pre-decomposition 77-line function, so it is evidence about behavior rather than
// a description of the post-split shape.
//
// parseArgs had NO direct test of its own. It was exercised only through subprocess
// runs of runStage.mjs, which reach a handful of its flags and none of its value
// coercions — and the one test file that names `parseArgs` covers a DIFFERENT
// function of the same name in trace/runReportCli.mjs. (There are three `parseArgs`
// in this skill; grep by path, not by symbol.)
//
// These are direct in-process calls: parseArgs is pure apart from the two removed-flag
// exits, so a subprocess would only obscure what is being pinned. The exits are covered
// separately by runStageWriteObjectMeta.test.mjs, which owns the process boundary.
import { describe, it, expect, afterEach, vi } from 'vitest'
import { parseArgs } from '../../lib/pipeline/cliArgs.mjs'

const priorFilter = process.env.SCENARIO_FILTER

afterEach(() => {
  if (priorFilter === undefined) delete process.env.SCENARIO_FILTER
  else process.env.SCENARIO_FILTER = priorFilter
})

describe('parseArgs — positionals', () => {
  // C1: argv[0] and argv[1] are always stage and runDir, present as keys even when
  // absent from argv. Callers read opts.stage/opts.runDir directly and branch on
  // falsiness (stageDispatch's usage error), so `undefined` is the contract.
  it('C1: stage and runDir come from argv[0] and argv[1], undefined when absent', () => {
    expect(parseArgs([])).toEqual({ stage: undefined, runDir: undefined })
    expect(parseArgs(['init'])).toEqual({ stage: 'init', runDir: undefined })
    expect(parseArgs(['init', '/run'])).toEqual({ stage: 'init', runDir: '/run' })
  })

  // C2: each positional-prefix verb claims rest[0] under its OWN option name.
  it.each([
    ['write-meta', 'scenarioId'],
    ['write-object-meta', 'objectName'],
    ['update-meta', 'metaId'],
    ['mark-object-dispatched', 'unitId'],
    ['mark-scenario-dispatched', 'unitId'],
    ['write-standalone-usage', 'fileId'],
  ])('C2: %s claims its leading positional as opts.%s', (stage, key) => {
    expect(parseArgs([stage, '/run', 'VALUE'])[key]).toBe('VALUE')
  })

  // C3: the positional is claimed only when it does NOT look like a flag, so a verb
  // invoked with flags only never swallows the first flag as its positional.
  it('C3: a leading `--flag` is not claimed as the positional', () => {
    const opts = parseArgs(['write-meta', '/run', '--agent-name', 'planner'])
    expect(opts.scenarioId).toBeUndefined()
    expect(opts.agentName).toBe('planner')
  })

  // C4: a stage with no prefix rule leaves rest[0] to the flag loop, which ignores it.
  // `constructor` is the case that matters: it is a real string an operator can pass,
  // and it names an inherited Object.prototype member. Any lookup table keyed by stage
  // must answer "no rule" for it rather than an inherited value — the #446 bug, where
  // STAGE_HANDLERS['constructor'] resolved to an inherited function and ran as a handler.
  it('C4: a stage with no prefix rule claims nothing — including `constructor`', () => {
    expect(parseArgs(['constructor', '/run', 'VALUE'])).toEqual({ stage: 'constructor', runDir: '/run' })
    expect(parseArgs(['toString', '/run', 'VALUE'])).toEqual({ stage: 'toString', runDir: '/run' })
    expect(parseArgs(['init', '/run', 'VALUE'])).toEqual({ stage: 'init', runDir: '/run' })
  })

  // C5: exactly ONE leading positional is consumed; a second is left to the flag loop
  // and ignored, never claimed by a second prefix rule.
  it('C5: only one leading positional is consumed', () => {
    expect(parseArgs(['write-meta', '/run', 'FIRST', 'SECOND'])).toEqual({
      stage: 'write-meta', runDir: '/run', scenarioId: 'FIRST',
    })
  })

  // C6: --unit-id is BOTH a positional (mark-*-dispatched) and a flag, and the flag is
  // parsed after the positional, so it wins. The collision is real, not theoretical.
  it('C6: the --unit-id flag overwrites the positional unitId', () => {
    expect(parseArgs(['mark-object-dispatched', '/run', 'FROM-POSITIONAL', '--unit-id', 'FROM-FLAG']).unitId)
      .toBe('FROM-FLAG')
  })
})

describe('parseArgs — value coercion', () => {
  // C7: `Number(x) || 10`. Zero and unparseable both fall back, which is why '0' cannot
  // be used to mean "no timeout".
  it.each([['30', 30], ['0', 10], ['abc', 10], ['-5', -5]])(
    'C7: --scenario-timeout %s becomes %s', (given, expected) => {
      expect(parseArgs(['execution', '/run', '--scenario-timeout', given]).scenarioTimeout).toBe(expected)
    })

  // C8: the write-meta counters share a `Number(x) || 0` shape, so a non-numeric value
  // is silently 0 rather than an error.
  it.each([
    ['--wiki-articles', 'wikiArticles'],
    ['--lessons-in', 'lessonsIn'],
    ['--lessons-out', 'lessonsOut'],
  ])('C8: %s coerces with Number(x) || 0', (flag, key) => {
    expect(parseArgs(['write-meta', '/run', flag, '7'])[key]).toBe(7)
    expect(parseArgs(['write-meta', '/run', flag, 'abc'])[key]).toBe(0)
    expect(parseArgs(['write-meta', '/run', flag, '0'])[key]).toBe(0)
  })

  // C9: #374 — --attempt and --generation are kept RAW. `Number(x) || 1` had mapped
  // '0', '-1', 'abc' and absent alike onto 1, silently mis-booking the retry budget.
  // The sub-command handlers validate via parseAttemptArg and fail loudly instead.
  it.each(['--attempt', '--generation'])('C9: %s is kept raw, never coerced', (flag) => {
    const key = flag === '--attempt' ? 'attempt' : 'generation'
    expect(parseArgs(['commit-unit', '/run', flag, '0'])[key]).toBe('0')
    expect(parseArgs(['commit-unit', '/run', flag, 'abc'])[key]).toBe('abc')
  })

  // C10: booleans compare against the exact string 'true', so 'TRUE'/'1'/'yes' are false.
  it.each([
    ['--fallback-used', 'fallbackUsed'],
    ['--nothing-durable', 'nothingDurable'],
    ['--created', 'created'],
    ['--parallel', 'parallel'],
  ])('C10: %s is true only for the exact string "true"', (flag, key) => {
    expect(parseArgs(['write-meta', '/run', flag, 'true'])[key]).toBe(true)
    expect(parseArgs(['write-meta', '/run', flag, 'TRUE'])[key]).toBe(false)
    expect(parseArgs(['write-meta', '/run', flag, 'false'])[key]).toBe(false)
  })

  // C11: --profiles-list takes no value, so the token after it is still parsed as a flag.
  // Every other flag consumes the next token.
  it('C11: --profiles-list is valueless and does not swallow the next flag', () => {
    const opts = parseArgs(['profiles', '/run', '--profiles-list', '--profile', 'chrome'])
    expect(opts.profilesListMode).toBe(true)
    expect(opts.profileCliDefault).toBe('chrome')
  })

  it('parses --reuse-plan-from as a raw named prior run dir', () => {
    expect(parseArgs(['test_plan', '/run', '--reuse-plan-from', '/prior/run']).reusePlanFrom)
      .toBe('/prior/run')
  })

  it('parses --legacy-plan as a valueless flag', () => {
    const opts = parseArgs(['init', '/run', '--legacy-plan', '--qa-plan', '/tmp/qa_plan_final.md'])
    expect(opts.legacyPlan).toBe(true)
    expect(opts.qaPlan).toBe('/tmp/qa_plan_final.md')
  })

  it('parses --reason-file as a raw path and --check as a valueless flag for the invalidate verb', () => {
    const opts = parseArgs(['invalidate', '/run', '--reason-file', '/r.md', '--check', '--qa-plan', '/plan.md'])
    expect(opts.reasonFile).toBe('/r.md')
    expect(opts.checkOnly).toBe(true)
    expect(opts.qaPlan).toBe('/plan.md')
  })

  it('parses execution-control payload and identity flags without discarding them', () => {
    const opts = parseArgs(['commit-auxiliary', '/run',
      '--policy-file', '/policy.json', '--bindings-file', '/bindings.json',
      '--checkpoint-file', '/checkpoint.json', '--ack-file', '/ack.json',
      '--auxiliary-file', '/aux.json', '--aux-id', 'aux-id', '--result-file', '/result.json',
      '--state', 'draining',
      '--action-argv-file', '/run/action.json', '--browser-cli-path', '/forbidden/bin',
    ])
    expect(opts).toMatchObject({
      policyFile: '/policy.json', bindingsFile: '/bindings.json',
      checkpointFile: '/checkpoint.json', ackFile: '/ack.json',
      auxiliaryFile: '/aux.json', auxId: 'aux-id', resultFile: '/result.json',
      admissionState: 'draining',
      actionArgvFile: '/run/action.json', browserCliPath: '/forbidden/bin',
    })
  })

  it('threads named profile overrides into the stage options shape', () => {
    const opts = parseArgs(['profile_collection', '/run',
      '--profile-role', 'mobile-test=mobile',
      '--profile-project', 'mobile-test=MicroStrategy Tutorial',
      '--profile-url-slot', 'mobile-test=default',
      '--profile-user-slot', 'mobile-test=default',
    ])
    expect(opts.profiles.overrides['mobile-test']).toEqual({
      role: 'mobile', project: 'MicroStrategy Tutorial', url_slot: 'default', user_slot: 'default',
    })
  })

  // C12: a value-taking flag in final position reads past the end and stores undefined
  // rather than throwing — the key is present, which is what callers branch on.
  it('C12: a trailing value-taking flag yields undefined, not a throw', () => {
    const opts = parseArgs(['execution', '/run', '--qa-plan'])
    expect(opts).toHaveProperty('qaPlan')
    expect(opts.qaPlan).toBeUndefined()
  })

  // C13: unknown tokens are ignored outright — no throw, no key, no usage error. The
  // parser is deliberately permissive; validation lives in the sub-command handlers.
  it('C13: unknown flags and stray tokens are ignored', () => {
    expect(parseArgs(['execution', '/run', '--not-a-flag', 'x', 'stray'])).toEqual({
      stage: 'execution', runDir: '/run',
    })
  })

  // C13b: the same permissiveness must hold for tokens that name inherited
  // Object.prototype members. This is the #446 hazard on the FLAG table rather than the
  // stage table: argv is raw operator input, and a bare `constructor` looked up without
  // Object.hasOwn answers with an inherited function, whose `.coerce` is undefined — so
  // the parser throws `TypeError: spec.coerce is not a function` on a token the
  // pre-decomposition if/else chain simply ignored. Verified against the real table:
  // every one of these four crashes an unguarded lookup.
  it.each(['constructor', 'toString', 'valueOf', 'hasOwnProperty'])(
    'C13b: a bare `%s` token is ignored, not dereferenced as a flag spec', (token) => {
      expect(parseArgs(['execution', '/run', token, 'x'])).toEqual({
        stage: 'execution', runDir: '/run',
      })
    })

  // C14: --object-result-path is a removed value-taking flag. parseArgs calls
  // process.exit(2); the value must still be consumed so the next token is not a flag.
  // Process-boundary message coverage lives in runStageWriteObjectMeta.test.mjs.
  it('C14: --object-result-path exits 2 and consumes its value', () => {
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => {})
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      const opts = parseArgs(['write-object-meta', '/run', '--object-result-path', '--created', 'true'])
      expect(exit).toHaveBeenCalledWith(2)
      expect(opts.created).toBeUndefined()
      expect(opts).not.toHaveProperty('objectResultPath')
    } finally {
      exit.mockRestore()
      error.mockRestore()
    }
  })

  it('parses the parent runtime-adapter coordinates without coercing handles or timestamps', () => {
    const opts = parseArgs(['record-runtime-binding', '/run',
      '--manifest-path', '/run/spawn.json', '--request-index', '0',
      '--runtime', 'codex', '--task-handle', 'task:opaque/1',
      '--spawned-at', '2026-08-26T00:00:01.000Z', '--bound-at', '2026-08-26T00:00:02.000Z',
    ])
    expect(opts).toMatchObject({
      manifestPath: '/run/spawn.json', requestIndex: '0', runtime: 'codex',
      taskHandle: 'task:opaque/1', spawnedAt: '2026-08-26T00:00:01.000Z',
      boundAt: '2026-08-26T00:00:02.000Z',
    })
  })
})

describe('parseArgs — environment fallback', () => {
  // C15: SCENARIO_FILTER fills in only when the flag is absent; the flag always wins.
  it('C15: SCENARIO_FILTER applies only when --scenario-filter is absent', () => {
    process.env.SCENARIO_FILTER = 'from-env'
    expect(parseArgs(['execution', '/run']).scenarioFilter).toBe('from-env')
    expect(parseArgs(['execution', '/run', '--scenario-filter', 'from-flag']).scenarioFilter).toBe('from-flag')
  })

  // C16: the fallback tests the PARSED value, not the flag's presence, so an
  // explicitly-empty --scenario-filter is overridden by the env var.
  it('C16: an empty --scenario-filter value falls back to the env var', () => {
    process.env.SCENARIO_FILTER = 'from-env'
    expect(parseArgs(['execution', '/run', '--scenario-filter', '']).scenarioFilter).toBe('from-env')
  })

  it('C16b: with no env var an empty --scenario-filter stays empty', () => {
    delete process.env.SCENARIO_FILTER
    expect(parseArgs(['execution', '/run', '--scenario-filter', '']).scenarioFilter).toBe('')
  })
})
