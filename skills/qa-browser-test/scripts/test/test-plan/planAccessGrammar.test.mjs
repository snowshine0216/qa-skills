import { createHash } from 'node:crypto'
import { expect, it } from 'vitest'
import { renderUnitScaffold, buildProgressHeader } from '../../lib/test-plan/progressScaffold.mjs'
import { assertUnitParity } from '../../lib/progress-tracking/progressParity.mjs'
import { extractUnitBlocks } from '../../lib/progress-tracking/progressFragment.mjs'
import { parseTestProgress } from '../../lib/progress-tracking/parseTestProgress.mjs'
import { buildLocalReviewRequest } from '../../lib/review/reviewPromptBuilder.mjs'
import { redactPlanAccess } from '../../lib/test-plan/planAccessRedaction.mjs'
import { renderLegacyPlanAccess } from '../../lib/test-plan/legacyPlanAccess.mjs'

const canary = 'SYNTHETIC-GRAMMAR-CANARY'
const unit = { id: 'scenario-01--Library-Report--authoring', source_scenario_id: 'scenario-01',
  surface: 'Library-Report', mode: 'authoring', kind: 'browser', coverage_depth: 'master' }
const manifest = { execution_units: [unit], checks: [{ unit_id: unit.id,
  check_id: 'check-one', dimension: 'type', value: 'Date' }], dependencies: [] }
const planAccess = { library: { url: 'https://synthetic.invalid/Library', lanes: [1, 2, 3, 4, 5]
  .map((laneId) => ({ laneId, user: `synthetic-admin-${laneId}`, password: `${canary}-${laneId}` })) } }
const headerText = buildProgressHeader({ manifest, envInfo: {}, planAccess })
const digest = (text) => createHash('sha256').update(text).digest('hex')
const expand = (text) => text.replace(/\$\{QA_LANE_([1-5])_PASS\}/g, (_, lane) => `${canary}-${lane}`)

function acceptedRequest(text) {
  const blocks = extractUnitBlocks(text)
  expect(() => assertUnitParity({ shards: [{ blocks }] }, manifest, planAccess)).not.toThrow()
  return buildLocalReviewRequest({ headerText, shard: { id: 'library-01', unitIds: [unit.id], text },
    manifest, parsedPlan: { scenarios: [] }, rubrics: [], strategyTestRunDir: '/tmp/synthetic-grammar' })
}

it('projects an accepted H4 Setup instruction while hashing the untouched raw scaffold', () => {
  const text = renderUnitScaffold(unit, manifest, { planAccess })
    .replace('**Checks:**', `#### Extra setup\n3. [ ] Copy ${canary}-1 exactly.\n\n**Checks:**`)
  const before = digest(text)
  const request = acceptedRequest(text)
  expect(request.prompt).not.toContain(canary)
  expect(request.prompt).toContain('3. [ ] Copy ${QA_LANE_1_PASS} exactly.')
  expect(request.inputHashes.target_sha256).toBe(before)
  expect(request.inputHashes.header_sha256).toBe(digest(headerText))
  expect(digest(text)).toBe(before)
  expect(expand(redactPlanAccess(text, headerText))).toBe(text)
  expect(JSON.stringify(parseTestProgress(headerText + text))).not.toContain(canary)
})

const proseCases = [
  ...[4, 5, 6].flatMap((level) => ['', '  ', '\t'].map((indent) =>
    `${indent}${'#'.repeat(level)} Extra setup\n3. [ ] Copy ${canary}-2 exactly.`)),
  `**Important** ${canary}-3\n**Arbitrary prose:** ${canary}-4`,
  `  **Expected:** ${canary}-3\n\t**Status:** ${canary}-4`,
  ...['```', '~~~'].map((fence) => `${fence}markdown\n# Sample ${canary}-2\n## Example\n`
    + `### pretend-unit — sample\n**Expected:** ${canary}-3\n<!-- unit: pretend-unit -->\n`
    + `<!-- sid: scenario-999 -->\n${fence}\n3. [ ] Copy ${canary}-4 exactly.`),
  `| Lane | Password | Other |\n| --- | --- | --- |\n| 1 | ${canary}-2 | ${canary}-3 |`,
]

it.each(proseCases.flatMap((prose, index) => ['Setup', 'Notes'].flatMap((field) =>
  ['\n', '\r\n'].map((newline) => ({ index, prose, field, newline })))))(
  'projects accepted $field prose case $index with $newline line endings losslessly', ({ prose, field, newline }) => {
    const scaffold = renderUnitScaffold(unit, manifest, { planAccess })
    const text = (field === 'Setup'
      ? scaffold.replace('**Checks:**', `${prose}\n\n**Checks:**`)
      : scaffold + `\n**Notes:**\n${prose}\n`).replace(/\n/g, newline)
    const before = digest(text)
    const request = acceptedRequest(text)
    expect(request.prompt).not.toContain(canary)
    expect(request.inputHashes.target_sha256).toBe(before)
    expect(digest(text)).toBe(before)
    const safe = redactPlanAccess(text, headerText)
    expect(expand(safe)).toBe(text)
    expect(redactPlanAccess(safe, headerText)).toBe(safe)
    expect(JSON.stringify(parseTestProgress(headerText + text))).not.toContain(canary)
  })

it.each(['Steps', 'Notes'])('retains v1 field grammar inside mutable %s prose', (field) => {
  const text = `<!-- sid: scenario-01 -->\n### scenario-01 — Synthetic legacy (P2)\n**Status:** ⏳ Pending\n`
    + `**Steps:**\n1. [ ] Open synthetic report.\n**Expected:** A visible report\n**Notes:**\n`
  const prose = `#### Extra details\n**Coverage depth:** ${canary}-2\n**Fixture:** ${canary}-3\n`
    + `**Depends on:** ${canary}-4\n**Checks:** ${canary}-5\n3. [ ] Copy ${canary}-1 exactly.\n`
  const raw = field === 'Steps' ? text.replace('**Expected:**', `${prose}**Expected:**`) : text + prose
  const legacyHeader = headerText.replace('<!-- coverage_contract_version: 2 -->', '')
  const parsed = parseTestProgress(legacyHeader + raw)
  expect(parsed.scenarios).toHaveLength(1)
  expect(parsed.scenarios[0].expected).toBe('A visible report')
  const request = buildLocalReviewRequest({ headerText: legacyHeader,
    shard: { id: 'legacy-01', unitIds: [], text: raw }, manifest: { execution_units: [], checks: [] },
    parsedPlan: { scenarios: [] }, rubrics: [], strategyTestRunDir: '/tmp/synthetic-grammar' })
  expect(request.prompt).not.toContain(canary)
  expect(expand(redactPlanAccess(raw, legacyHeader))).toBe(raw)
  expect(request.inputHashes.target_sha256).toBe(digest(raw))
})

it.each(['\n', '\r\n'])('preserves the rendered legacy access field with %j line endings', (newline) => {
  const access = { library: { ...planAccess.library,
    lanes: planAccess.library.lanes.map((lane) => ({ ...lane, password: 'Setup' })) } }
  const plan = { scenarios: [{ id: 'scenario-01', matrix: [{ surface: 'Library-Report', mode: 'authoring' }] }] }
  const authored = '# Test Progress\n## Scenarios\n### scenario-01 — Synthetic legacy (P2)\n'
    + '**Status:** ⏳ Pending\n**Steps:**\n1. [ ] Open report.\n**Expected:** Setup oracle\n'
  const raw = renderLegacyPlanAccess(authored, plan, access).replace(/\n/g, newline)
  const safe = redactPlanAccess(raw)
  expect(safe).toContain(`**Setup:**${newline}`)
  expect(safe).toContain('using password ${QA_LANE_1_PASS}.')
  expect(safe).toContain(`**Expected:** Setup oracle${newline}`)
  expect(safe.replace(/\$\{QA_LANE_[1-5]_PASS\}/g, 'Setup')).toBe(raw)
})

it('keeps accepted structural identities, status metadata and oracles literal when values overlap them', () => {
  const passwords = ['scenario-01', 'check-one', 'master', 'Pending', 'Date']
  const access = { library: { ...planAccess.library,
    lanes: planAccess.library.lanes.map((lane, i) => ({ ...lane, password: passwords[i] })) } }
  const header = buildProgressHeader({ manifest, envInfo: {}, planAccess: access })
  const text = renderUnitScaffold(unit, manifest, { planAccess: access })
    + '**Expected:** Date remains visible\n**Notes:** scenario-01/check-one/master/Pending/Date\n'
  expect(() => assertUnitParity({ shards: [{ blocks: extractUnitBlocks(text) }] }, manifest, access)).not.toThrow()
  const request = buildLocalReviewRequest({ headerText: header,
    shard: { id: 'library-01', unitIds: [unit.id], text }, manifest,
    parsedPlan: { scenarios: [] }, rubrics: [], strategyTestRunDir: '/tmp/synthetic-grammar' })
  const safe = redactPlanAccess(text, header)
  for (const immutable of [`<!-- unit: ${unit.id} -->`, `### ${unit.id} — scenario-01`,
    '**Status:** ⏳ Pending', '**Coverage depth:** master', '- [ ] `check-one` type = Date',
    '**Expected:** Date remains visible']) expect(safe).toContain(immutable)
  expect(safe).toContain('**Notes:** ${QA_LANE_1_PASS}/${QA_LANE_2_PASS}/${QA_LANE_3_PASS}/${QA_LANE_4_PASS}/${QA_LANE_5_PASS}')
  expect(request.prompt).toContain(safe)
  expect(request.inputHashes.target_sha256).toBe(digest(text))
})

it('preserves an accepted table-shaped Expected oracle instead of treating it as the access table', () => {
  const oracle = '| Lane | Password | Other |\n| --- | --- | --- |\n| 1 | literal-oracle | Date |'
  const text = renderUnitScaffold(unit, manifest, { planAccess }) + `**Expected:**\n${oracle}\n`
  const request = acceptedRequest(text)
  expect(request.prompt).toContain(oracle)
  expect(redactPlanAccess(text, headerText)).toContain(oracle)
  expect(request.inputHashes.target_sha256).toBe(digest(text))
})
