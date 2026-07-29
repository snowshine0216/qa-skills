// PURE: the resolved parameters a qa-browser-test stage was invoked with.
//
// The counterpart to stageDeclaredIo, and the same split as the orchestrator's
// phaseInvocationParams: that module says which files a stage touches, this one
// says which arguments produced them. An `execution` io row naming a scenario
// container says nothing about which lanes were open, whether the run was
// headless, or which environment it ran against — and without those the stage
// cannot be reproduced from its own trace.
//
// THE ALLOWLIST IS A REDACTION BOUNDARY. trace.jsonl is append-only and outlives
// the process, so a credential written into it once cannot be unwritten. This
// module is stricter than the orchestrator's for a specific reason: this skill's
// task.json carries an `envs` tree of URLs and user slots.
//
//   * QA_BROWSER_TEST_PASS and QA_BROWSER_PW_SESSION are credentials outright.
//   * QA_BROWSER_TEST_USER is an identity.
//   * QA_BROWSER_ENVS_JSON is the whole env tree serialized into one variable.
//
// None are on the list. From `envs` only the environment NAMES are traced —
// "this ran against library and webstation" is the parameter a reader needs;
// the URLs and user slots are already in task.json for anyone who needs them,
// and copying them into an append-only file adds exposure without adding an
// answer.
const isEmpty = (value) => value === null
  || value === undefined
  || value === ''
  || (Array.isArray(value) && value.length === 0)

function pick(source, keys) {
  const picked = {}
  for (const key of keys) {
    const value = source?.[key]
    if (!isEmpty(value)) picked[key] = Array.isArray(value) ? [...value] : value
  }
  return picked
}

/**
 * Behaviour-changing env flags that are safe to persist.
 *
 * Excluded and why:
 *   QA_BROWSER_TEST_PASS / _PW_SESSION   credentials
 *   QA_BROWSER_TEST_USER                 an identity
 *   QA_BROWSER_ENVS_JSON                 the whole env tree, URLs and users
 *   QA_BROWSER_RUN_DIR / _SCRATCH_DIR    already the run's own coordinates
 *   QA_BROWSER_*_BIN / _DIR              local paths, not behaviour switches
 */
export const TRACED_ENV_FLAGS = Object.freeze([
  'QA_BROWSER_DEFECT_SEVERITY_GATE',
  'QA_BROWSER_DISABLE_RUN_USAGE_AGGREGATE',
  'QA_BROWSER_FILE_DEFECTS',
  'QA_BROWSER_HEADLESS',
  'QA_BROWSER_LANES',
  'QA_BROWSER_MODEL_ID',
  'QA_BROWSER_PARALLEL',
  'QA_BROWSER_PREP_BATCH_FORCE',
  'QA_BROWSER_PROMPT_ON_MISSING_FINDINGS',
  'QA_BROWSER_RETRY_SKIPPED',
  'QA_BROWSER_SKIP_CONFIRM',
])

const TRACED_TASK_FIELDS = Object.freeze([
  'run_id',
  'qa_plan_path',
  'status',
  'review_iteration',
  'user_plan_approval_iteration',
])

// Names only. See the module header: the URLs and user slots stay in task.json.
const environmentNames = (envs) => (envs && typeof envs === 'object' && !Array.isArray(envs)
  ? Object.keys(envs)
  : [])

/**
 * Pure: `{ entry, params }` for one stage invocation.
 *
 * `stageState` is the task's own per-stage record. Its status and attempt count
 * are what distinguish a first pass from a resume, which is the first question
 * asked of any stage that appears twice in a trace.
 */
export function stageInvocationParams({ stage, runDir, task = {}, env = {} } = {}) {
  const safeTask = task || {}
  const tracedEnv = pick(env || {}, TRACED_ENV_FLAGS)
  const stageState = safeTask.stages?.[stage] ?? null
  const environments = environmentNames(safeTask.envs)
  const scenarios = Array.isArray(safeTask.scenarios) ? safeTask.scenarios.length : null

  const params = {
    stage,
    run_dir: runDir,
    ...pick(safeTask, TRACED_TASK_FIELDS),
    ...(environments.length > 0 ? { environments } : {}),
    ...(safeTask.flags && typeof safeTask.flags === 'object' ? { flags: { ...safeTask.flags } } : {}),
    // 0 scenarios is a real and important state — a plan that produced none —
    // so this one is written whenever the list exists at all, rather than being
    // dropped by the empty check the other fields use.
    ...(scenarios === null ? {} : { scenario_count: scenarios }),
    ...(stageState ? { stage_status: stageState.status ?? null } : {}),
    ...(Object.keys(tracedEnv).length > 0 ? { env: tracedEnv } : {}),
  }

  return { entry: `stageDispatch.mjs ${stage}`, params }
}
