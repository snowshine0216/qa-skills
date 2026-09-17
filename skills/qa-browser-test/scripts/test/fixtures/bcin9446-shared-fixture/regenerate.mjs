#!/usr/bin/env node
// Project the sanitized BCIN-9446 plan into scenarios.json and fail closed
// if any fixture data file still carries a lab-host token.

import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseQaPlan } from '../../../lib/test-plan/parseQaPlan.mjs'

const FIXTURE_DIR = dirname(fileURLToPath(import.meta.url))
const SANITIZED_PLAN = join(FIXTURE_DIR, 'qa_plan_input.sanitized.md')
const SCENARIOS_PATH = join(FIXTURE_DIR, 'scenarios.json')
const SKIP_FILES = new Set(['README.md', 'regenerate.mjs'])
const DATA_FILE_RE = /\.(json|md)$/
const HOST_TOKEN_RE = new RegExp(`${'tec'}-l-|labs\\.microstrategy|microstrategy\\.com`)

function projectScenario(scenario) {
  return {
    id: scenario.id,
    title: scenario.title,
    priority: scenario.priority,
    category: scenario.category,
    subcategory: scenario.subcategory,
    iterates: scenario.iterates,
    matrix: scenario.matrix,
    requires_capabilities: scenario.requires_capabilities,
    fixture_isolation: scenario.fixture_isolation,
    steps: scenario.steps.map(({ action, expected }) => ({ action, expected })),
  }
}

function assertSanitized(dir) {
  const hits = readdirSync(dir)
    .filter((name) => !SKIP_FILES.has(name) && DATA_FILE_RE.test(name))
    .filter((name) => HOST_TOKEN_RE.test(readFileSync(join(dir, name), 'utf8')))
  if (hits.length > 0) throw new Error(`lab-host token found in ${hits.join(', ')}`)
}

const parsed = parseQaPlan(readFileSync(SANITIZED_PLAN, 'utf8'))
writeFileSync(SCENARIOS_PATH, `${JSON.stringify(parsed.scenarios.map(projectScenario), null, 2)}\n`)
assertSanitized(FIXTURE_DIR)
