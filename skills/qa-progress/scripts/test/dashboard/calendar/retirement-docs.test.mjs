import { expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

const root = new URL('../../../../../../', import.meta.url)
const read = path => readFileSync(new URL(path, root), 'utf8')

it('keeps QA Progress guidance in its skill docs while README stays focused on core skills', () => {
  const skill = read('skills/qa-progress/SKILL.md')
  const daily = read('skills/qa-progress/references/daily-reporter.md')
  const readme = read('README.md')

  expect(skill.indexOf('references/dashboard.md')).toBeLessThan(skill.indexOf('## Operations'))
  expect(skill).toContain('legacy offline artifact creation and replay compatibility')
  expect(daily).toContain('# Legacy daily artifact and replay reference')
  expect(daily.replace(/\s+/g, ' ')).toContain('No schedule, post, attachment, chat handoff or bot delivery is active')
  expect(daily).not.toContain('Run daily at 18:00')
  expect(daily).not.toContain('Send the report/package as the first message')
  expect(readme).toContain('`qa-test-plan`')
  expect(readme).toContain('`qa-test-run`')
  expect(readme).not.toContain('## AI Validation Metrics')
})

it('documents calendar state, durable envelopes, captured local Sync, and the dated domain amendment', () => {
  const dashboard = read('skills/qa-progress/references/dashboard.md')
  const context = read('CONTEXT.md')
  expect(dashboard).toContain('start`, `end`, `syncStart`, `syncEnd`, `area` and `metric')
  expect(dashboard).toContain('Complete-empty requires')
  expect(dashboard).toContain('**read-only Jira verification**')
  expect(dashboard).toContain('**latest verification per issue in the selected range**')
  expect(dashboard).toContain('current label selectors, terminal pagination')
  expect(dashboard).toContain('Retry original failed sources')
  expect(dashboard).toContain('metrics.sqlite')
  expect(dashboard).toContain('review.sqlite')
  expect(context).toContain('2026-10-28 AI Validation Metrics amendment')
  expect(context).toContain('true / (true + false)')
  expect(context).toContain('central RCA ownership')
})

it('keeps item search and saved report models in the historical evidence compatibility scope', () => {
  const dashboard = read('skills/qa-progress/references/dashboard.md').replace(/\s+/g, ' ')
  expect(dashboard).not.toContain('The dashboard exposes source health, unknown coverage, missing-day gaps, item search, stream filters')
  expect(dashboard).not.toContain('Without a recorded model, totals remain unknown')
  expect(dashboard).toContain('The historical evidence compatibility API exposes item search and stream filters')
  expect(dashboard).toContain('Calendar counts come from retained application records')
})
