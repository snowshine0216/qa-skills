import { describe, expect, it } from 'vitest'
import { hasUnitAccess, renderPlanAccess } from '../../lib/test-plan/planAccess.mjs'
import { redactPlanAccess } from '../../lib/test-plan/planAccessRedaction.mjs'
import { parseTestProgress } from '../../lib/progress-tracking/parseTestProgress.mjs'
import { buildReviewPrompt, buildLocalReviewRequest } from '../../lib/review/reviewPromptBuilder.mjs'

const unit = { source_scenario_id: 'scenario-01', surface: 'Library-Report' }
const access = (password) => ({ library: { url: 'https://synthetic.invalid/Library', lanes: [1, 2, 3, 4, 5]
  .map((laneId) => ({ laneId, user: `ai-admin-${laneId}`, password })) } })
const block = (setup) => `### scenario-01--Library-Report--authoring — oracle
**Status:** ⏳ Pending
**Setup:**
${setup}
**Checks:**
- [ ] \`scenario-01::check-01\` scenario value is visible
**Expected:** scenario value is visible
**Notes:**
`

const setupLines = (password) => [
  `Navigate to https://synthetic.invalid/Library; sign in as ai-admin-1 with credential \`${password}\`.`,
  `Navigate to https://synthetic.invalid/Library; sign in as ai-admin-1 with credential ${password}.`,
  `https://synthetic.invalid/Library\nai-admin-1\nUse \`${password}\` to authenticate.`,
  `https://synthetic.invalid/Library\nai-admin-1\nPassword: ${password}`,
  `https://synthetic.invalid/Library\nAccount ai-admin-1; authenticate with ${password}.`,
]

describe('shared accepted credential occurrence projection', () => {
  it.each(setupLines('SYNTHETIC-SECRET-CANARY'))('masks accepted explicit access wording in parser and reviewer JSON', (setup) => {
    const planAccess = access('SYNTHETIC-SECRET-CANARY')
    const headerText = renderPlanAccess(planAccess, {})
    const text = block(setup.split('\n').map((line, i) => `${i + 1}. [ ] ${line}`).join('\n'))
    const original = headerText + '\n<!-- coverage_contract_version: 2 -->\n' + text
    expect(hasUnitAccess(text, unit, planAccess)).toBe(true)
    expect(JSON.stringify(parseTestProgress(original))).not.toContain('SYNTHETIC-SECRET-CANARY')
    expect(redactPlanAccess(original)).not.toContain('SYNTHETIC-SECRET-CANARY')
    const review = buildLocalReviewRequest({ headerText, shard: { id: 'library-01', unitIds: ['scenario-01--Library-Report--authoring'], text },
      manifest: { execution_units: [], checks: [] }, parsedPlan: { scenarios: [] }, rubrics: [], strategyTestRunDir: '/tmp/synthetic' })
    expect(JSON.stringify(review)).not.toContain('SYNTHETIC-SECRET-CANARY')
    expect(original).toBe(headerText + '\n<!-- coverage_contract_version: 2 -->\n' + text)
  })

  it.each([
    '2. [ ] For reauthentication, use credential SYNTHETIC-SECRET-CANARY.',
    '2. [ ] SYNTHETIC-SECRET-CANARY',
    '\nSYNTHETIC-SECRET-CANARY',
    '**Notes:** Without a label: SYNTHETIC-SECRET-CANARY',
  ])('projects every repeated value independently of access context: %s', (extra) => {
    const planAccess = access('SYNTHETIC-SECRET-CANARY')
    const headerText = renderPlanAccess(planAccess, {})
    const text = block('1. [ ] https://synthetic.invalid/Library; ai-admin-1; credential `SYNTHETIC-SECRET-CANARY`.\n' + extra)
    expect(hasUnitAccess(text, unit, planAccess)).toBe(true)
    expect(JSON.stringify(parseTestProgress(headerText + '\n<!-- coverage_contract_version: 2 -->\n' + text))).not.toContain('SYNTHETIC-SECRET-CANARY')
    const request = buildLocalReviewRequest({ headerText, shard: { id: 'library-01', unitIds: [], text },
      manifest: { execution_units: [], checks: [] }, parsedPlan: { scenarios: [] }, rubrics: [], strategyTestRunDir: '/tmp/synthetic' })
    expect(JSON.stringify(request)).not.toContain('SYNTHETIC-SECRET-CANARY')
  })

  it('reconstructs overlapping mutable vocabulary while keeping identities and oracles', () => {
    const text = block('1. [ ] https://synthetic.invalid/Library; ai-admin-1; use credential scenario.\n2. [ ] Open scenario report.')
    const safe = redactPlanAccess(text, renderPlanAccess(access('scenario'), {}))
    expect(hasUnitAccess(text, unit, access('scenario'))).toBe(true)
    expect(safe).toContain('use credential ${QA_LANE_1_PASS}.')
    expect(safe).toContain('Open ${QA_LANE_1_PASS} report.')
    expect(safe).toContain('`scenario-01::check-01` scenario value is visible')
    expect(safe).toContain('**Expected:** scenario value is visible')
  })

  it('rejects ambiguous unquoted occurrences without credential context', () => {
    const text = block('1. [ ] https://synthetic.invalid/Library\n2. [ ] ai-admin-1\n3. [ ] Open scenario report.')
    expect(hasUnitAccess(text, unit, access('scenario'))).toBe(false)
  })
})

// Formatting and examples are still mutable prose, not an escape from projection.
it.each([
  '**Important** SYNTHETIC-SECRET-CANARY',
  '```text\n**Expected:** SYNTHETIC-SECRET-CANARY\n# Example SYNTHETIC-SECRET-CANARY\n```',
  '~~~text\nSYNTHETIC-SECRET-CANARY\n~~~',
])('projects all Notes content before embedding it in reviewer wrappers: %s', (notes) => {
  const headerText = renderPlanAccess(access('SYNTHETIC-SECRET-CANARY'), {})
  const text = block('1. [ ] https://synthetic.invalid/Library; ai-admin-1; credential `SYNTHETIC-SECRET-CANARY`.') + notes
  const raw = headerText + '\n<!-- coverage_contract_version: 2 -->\n' + text
  expect(JSON.stringify(parseTestProgress(raw))).not.toContain('SYNTHETIC-SECRET-CANARY')
  expect(redactPlanAccess(raw)).not.toContain('SYNTHETIC-SECRET-CANARY')
  const local = buildLocalReviewRequest({ headerText, shard: { id: 'library-01', unitIds: [], text },
    manifest: { execution_units: [], checks: [] }, parsedPlan: { scenarios: [] }, rubrics: [], strategyTestRunDir: '/tmp/synthetic' })
  expect(JSON.stringify(local)).not.toContain('SYNTHETIC-SECRET-CANARY')
  const legacy = buildReviewPrompt({ testPlanText: raw, rubrics: [], strategyTestRunDir: '/tmp/synthetic' })
  expect(legacy).not.toContain('SYNTHETIC-SECRET-CANARY')
})

it('projects repeated synthetic values in every mutable field before parser/reviewer JSON serialization', () => {
  const passwords = ['SYNTHETIC-CANARY-alpha', 'SYNTHETIC-CANARY-alpha-long',
    'SYNTHETIC-CANARY-$&.[\\]{}()+?^', 'SYNTHETIC-CANARY-"quoted"', 'SYNTHETIC-CANARY-🧪']
  const planAccess = { library: { ...access('unused').library,
    lanes: passwords.map((password, index) => ({ laneId: index + 1, user: `ai-admin-${index + 1}`, password })) } }
  const headerText = renderPlanAccess(planAccess, {})
  const expand = (text) => text.replace(/\$\{QA_LANE_([1-5])_PASS\}/g, (_, lane) => passwords[Number(lane) - 1])
  for (const password of passwords) {
    for (const wrap of [(s) => s, (s) => `"${s}"`, (s) => `\`${s}\``, (s) => `prefix${s}suffix`]) {
      const action = `Reopen report with ${wrap(password)}; ${wrap(password)}.`
      const notes = `Unlabelled ${wrap(password)}\n\n**Important** ${wrap(password)}`
      const text = block(`1. [ ] https://synthetic.invalid/Library; ai-admin-1; credential \`${passwords[0]}\`.\n2. [ ] ${action}`) + notes
      const raw = headerText + '\n<!-- coverage_contract_version: 2 -->\n' + text
      const parsed = parseTestProgress(raw)
      const reviewer = buildLocalReviewRequest({ headerText, shard: { id: 'library-01', unitIds: [], text },
        manifest: { execution_units: [], checks: [] }, parsedPlan: { scenarios: [] }, rubrics: [], strategyTestRunDir: '/tmp/synthetic' })
      expect(hasUnitAccess(text, unit, planAccess)).toBe(true)
      expect(JSON.stringify(reviewer)).not.toContain('SYNTHETIC-CANARY')
      for (const value of passwords) {
        expect(JSON.stringify(parsed)).not.toContain(value)
        expect(JSON.stringify(reviewer)).not.toContain(value)
      }
      expect(expand(parsed.scenarios[0].setup_steps[1].action)).toBe(action)
      expect(expand(parsed.scenarios[0].notes)).toBe(notes)
      expect(expand(redactPlanAccess(text, headerText))).toBe(text)
      expect(redactPlanAccess(redactPlanAccess(text, headerText), headerText)).toBe(redactPlanAccess(text, headerText))
    }
  }
})
