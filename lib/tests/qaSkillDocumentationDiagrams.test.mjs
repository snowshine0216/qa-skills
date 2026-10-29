import { expect, it } from 'vitest'
import { parseHtml } from './qaSkillDocumentationSupport.mjs'

it('summarizes the two-week enhancement window with evidence and next work', () => {
  const report = parseHtml('docs', 'recent-qa-skill-enhancements.html')
  for (const marker of [
    '2026-07-10', '2026-07-24', 'The finding, stated first', 'The window at a glance',
    'Record shape', 'Planner recall: from 0.021 to 0.208, and an honest stop',
    'Execution contract: from prose plan to frozen identity',
    'Knowledge durability: the 143 findings that were never saved',
    'The silent-failure sweep: guards, parsers, and a test suite lying about itself',
    'Decomposition and the ratchet that admits it isn\'t done',
    'Silent-failure inventory', 'Why 3,830 tests did not catch any of this',
    'Half of the post-hoc diagnoses were wrong',
    'What is still broken', 'An evaluation scorecard', 'Seven lessons, each paid for',
    'Method, scope, and what this report does not cover',
  ]) expect(report.body.textContent).toContain(marker)
  expect(report.querySelector('#report-container')).not.toBeNull()
  expect(report.querySelector('.toolbar')).not.toBeNull()
})
