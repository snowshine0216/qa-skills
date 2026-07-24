// Pure: build test_progress.md in BCED-4945 format.
//
// Generates the single-document progress tracker with:
// 1. Environment table
// 2. Test Objects section (at top, when objects exist)
// 3. Test Data Files section (when files exist)
// 4. Test Execution Matrix (all scenarios with pending status)
//
// Also provides updateTestResult for in-place result updates.

// Pure: extract numeric test number from scenario id
function testNumber(scenarioId) {
  const match = scenarioId.match(/(\d+)$/)
  return match ? Number(match[1]) : 0
}

// Pure: build the header section with environment table.
// When `envInfo.envs` is present the table lists every (role, slot) URL + user.
// Otherwise we fall back to the legacy flat `url` / `user` fields.
export function buildProgressHeader(envInfo, issueKey) {
  const rows = []
  const envs = envInfo?.envs
  if (envs) {
    for (const role of ['library', 'webstation', 'bi_web']) {
      const roleEnv = envs[role]
      if (!roleEnv) continue
      const urlSlots = Object.entries(roleEnv.urls || {})
      const userSlots = Object.entries(roleEnv.users || {})
      if (urlSlots.length === 0 && userSlots.length === 0) continue
      for (const [slot, url] of urlSlots) {
        rows.push(`| **${role}.${slot}.url** | \`${url}\` |`)
      }
      for (const [slot, userSlot] of userSlots) {
        rows.push(`| **${role}.${slot}.user** | \`${userSlot.user}\` (pass env: \`${userSlot.pass_env}\`) |`)
      }
    }
    rows.push(`| **Project** | ${envInfo.project || 'unknown'} |`)
  } else {
    rows.push(`| **URL** | \`${envInfo?.url || 'unknown'}\` |`)
    rows.push(`| **Login** | \`${envInfo?.user || 'unknown'}\` |`)
    rows.push(`| **Project** | ${envInfo?.project || 'unknown'} |`)
  }

  return `# ${issueKey} — Browser Test Progress Tracker

## Status: PENDING

## 1. Test Environment

| Property | Value |
|---|---|
${rows.join('\n')}
`
}

// Pure: build the Test Objects section for platform objects.
// Returns empty string if no objects.
export function buildObjectsSection(platformObjects) {
  if (!platformObjects || platformObjects.length === 0) return ''

  const lines = [
    '## 2. Test Objects',
    '',
    '| # | Object Name | Type | Status | Location |',
    '|---|-------------|------|--------|----------|',
  ]

  for (let i = 0; i < platformObjects.length; i += 1) {
    const obj = platformObjects[i]
    const status = obj.ready ? 'Created' : 'Pending'
    const location = obj.save_location || '-'
    lines.push(`| ${i + 1} | ${obj.object_name} | ${obj.object_type} | ${status} | ${location} |`)
  }

  lines.push('')
  return lines.join('\n')
}

// Pure: build the Test Data Files section.
// Returns empty string if no files.
export function buildTestDataSection(standaloneFiles) {
  if (!standaloneFiles || standaloneFiles.length === 0) return ''

  const lines = [
    '## 3. Test Data Files',
    '',
    '| # | File | Type | Content | Status |',
    '|---|------|------|---------|--------|',
  ]

  for (let i = 0; i < standaloneFiles.length; i += 1) {
    const file = standaloneFiles[i]
    const status = file.ready ? 'Ready' : 'Pending'
    const desc = file.description || '-'
    lines.push(`| ${i + 1} | ${file.object_name} | ${file.file_extension || 'file'} | ${desc} | ${status} |`)
  }

  lines.push('')
  return lines.join('\n')
}

// Pure: build the Test Execution Matrix section.
export function buildTestMatrixSection(scenarios) {
  if (!scenarios || scenarios.length === 0) {
    return '## 4. Test Execution Matrix\n\nNo test scenarios defined.\n'
  }

  const lines = [
    '## 4. Test Execution Matrix',
    '',
    '| # | Test Case | Priority | Status | Result | Notes |',
    '|---|-----------|----------|--------|--------|-------|',
  ]

  for (const scenario of scenarios) {
    const num = testNumber(scenario.id)
    lines.push(`| ${num} | ${scenario.title} | ${scenario.priority} | Pending | - | - |`)
  }

  lines.push('')
  return lines.join('\n')
}

// Pure: compose the full progress document.
// Objects section appears at top (before files), matching BCED-4945 format.
export function buildProgressDocument({ envInfo, issueKey, prerequisites, scenarios, dependencyType }) {
  const sections = [buildProgressHeader(envInfo, issueKey)]

  const hasObjects = dependencyType === 'objects_only' || dependencyType === 'files_and_objects'
  const hasFiles = dependencyType === 'files_only' || dependencyType === 'files_and_objects'

  if (hasObjects) {
    sections.push(buildObjectsSection(prerequisites.platform))
  }

  if (hasFiles) {
    sections.push(buildTestDataSection(prerequisites.standalone))
  }

  sections.push(buildTestMatrixSection(scenarios))

  return sections.join('\n')
}

// Task 7 (coverage-contract v3): the campaign-execution section. Every unit
// row is anchored on its SEMANTIC unit id (backtick-quoted, content-
// addressable — the same `- [ ] \`<id>\`` shape updateCheckBoxById targets);
// display ordinals are presentation only and never a reconcile key, so v3
// semantic IDs survive round trips through the progress artifact.
export function buildCampaignSection(view) {
  const units = view?.units ?? []
  if (units.length === 0) return ''
  const lines = ['## 5. Campaign Execution (coverage-contract v3)', '']
  for (const u of units) {
    const kind = u.canary_kind ? `${u.role}(${u.canary_kind})` : u.role
    const coordinate = u.mode ? `${u.surface}/${u.mode}` : `${u.surface ?? '-'}`
    lines.push(`- [ ] \`${u.unit_id}\` ${u.display_id} ${kind} ${coordinate} ${u.priority}`)
  }
  lines.push('')
  return lines.join('\n')
}

// Pure: update a scenario's result in the test execution matrix.
// Finds the row by test number (extracted from scenarioId) and replaces it.
// Returns the updated markdown string (or original if scenario not found).
export function updateTestResult(progressMd, scenarioId, result) {
  const num = testNumber(scenarioId)
  if (num === 0) return progressMd

  // Match the exact row: | <num> | ... | where <num> is the test number.
  // Use word boundary-like matching: the number must be surrounded by spaces and pipes.
  const rowPattern = new RegExp(`^\\| ${num} \\| (.+?) \\| (.+?) \\| .+? \\| .+? \\| .+? \\|$`, 'm')
  const match = progressMd.match(rowPattern)
  if (!match) return progressMd

  const title = match[1]
  const priority = match[2]
  const newRow = `| ${num} | ${title} | ${priority} | Done | ${result.status} | ${result.notes || '-'} |`

  return progressMd.replace(rowPattern, newRow)
}
