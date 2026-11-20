// One automatic re-dispatch (SPEC-hand-check F1), pure. A check ending INCONCLUSIVE (no output) or
// (invalid output: …), or an inconclusive one whose notes say the browser crashed, is dispatched
// once more in the same hand session; the second result stands. Environment reasons (host
// unreachable, login rejected, setup failed) and scope violations are not retried.
export const HAND_RETRY_MANIFEST_FILE = 'hand/manifest-retry.json'
const RETRIED_STATUS = new Set(['no-output', 'invalid-output'])
const ENVIRONMENT = /^INCONCLUSIVE \((host unreachable|login rejected|setup failed: .+)\)$/
const CRASH = /browser\s+crash/i

const crashed = (r) => r.status === 'checked' && r.verdict.startsWith('INCONCLUSIVE (') && !ENVIRONMENT.test(r.verdict) && CRASH.test(String(r.notes ?? ''))

/** The results dispatched once more. */
export const retryableResults = (results) => results.filter((r) => RETRIED_STATUS.has(r.status) || crashed(r))

/** The label of a check's first dispatch (manifest.mjs `hand:<slug>`). */
export const firstDispatch = (slug) => `hand:${slug}`

const retryTask = (verdict, task) => [
  `Second dispatch of this check (the first ended ${verdict}): start over in a fresh browser session; the first dispatch's files were moved to dispatch-1/.`,
  task,
].join('\n')

/** hand/manifest-retry.json: the original requests of the retried checks, each marked retryOf its first dispatch. */
export const retryManifest = ({ manifest, retry }) => ({
  ...manifest,
  stage: 'hand-retry',
  requests: manifest.requests
    .map((request) => ({ request, first: retry.find((r) => r.caseId === request.caseId) }))
    .filter(({ first }) => first)
    .map(({ request, first }) => ({
      ...request,
      retryOf: firstDispatch(request.slug),
      dispatch: { ...request.dispatch, args: { ...request.dispatch.args, label: `${firstDispatch(request.slug)}:retry`, task: retryTask(first.verdict, request.dispatch.args.task) } },
    })),
})

/** The second result, marked with its first dispatch and first verdict. */
export const withRetry = (result, first) => ({ ...result, retryOf: firstDispatch(first.slug), firstVerdict: first.verdict })
