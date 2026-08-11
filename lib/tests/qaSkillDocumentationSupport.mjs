import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { JSDOM } from 'jsdom'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
export const fromRoot = (...parts) => resolve(repoRoot, ...parts)
export const read = (...parts) => readFileSync(fromRoot(...parts), 'utf8')
export const parseHtml = (...parts) => new JSDOM(read(...parts)).window.document
export const suiteNames = [
  'capability-acquisition',
  'capability-article',
  'defect-recall',
  'execution-contract-shadow',
  'feature-decision',
  'phase2_5-integration',
  'plan-quality',
  'qa-plan-v2',
  'sibling-retrieval',
  'wiki-retrieval',
]
export const validStatuses = new Set([
  'GREEN · current',
  'GREEN · approval pending',
  'RED · known',
  'RED · unexpected',
  'STALE',
  'BLOCKED',
  'UNKNOWN',
  'INCOMPLETE',
])
