import { describe, it, expect } from 'vitest'
import { buildRcaPrompt } from '../scripts/lib/build-rca-prompt.mjs'

const baseContext = {
  issueKey: 'PAY-500',
  summary: 'International card payments fail at checkout',
  status: 'Resolved',
  priority: 'Critical',
  assignee: 'Frank',
  reporter: 'Grace',
  labels: ['payment', 'regression'],
  components: ['Checkout'],
  descriptionText: 'Customers with non-US cards get a 402 error when submitting payment.',
  comments: [
    { author: 'Frank', created: '2024-03-10', bodyText: 'Traced to currency code validation rejecting non-USD.' },
  ],
  prLinks: [{ url: 'https://github.com/org/repo/pull/200', title: 'fix: accept non-USD currencies' }],
  prUrls: ['https://github.com/org/repo/pull/200'],
  prDetails: [{
    url: 'https://github.com/org/repo/pull/200',
    title: 'fix: accept non-USD currencies',
    body: 'Removes hardcoded USD check in payment processor.',
    changedFiles: ['src/payment/processor.js'],
  }],
}

describe('buildRcaPrompt', () => {
  it('contains the issue key', () => {
    const prompt = buildRcaPrompt(baseContext)
    expect(prompt).toContain('PAY-500')
  })

  it('contains the summary', () => {
    const prompt = buildRcaPrompt(baseContext)
    expect(prompt).toContain('International card payments fail at checkout')
  })

  it('instructs LLM to produce all 8 RCA sections', () => {
    const prompt = buildRcaPrompt(baseContext)
    expect(prompt).toContain('Incident Summary')
    expect(prompt).toContain('References')
    expect(prompt).toContain('What Happened')
    expect(prompt).toContain('Five Whys')
    expect(prompt).toContain('Why It Was Not Discovered Earlier')
    expect(prompt).toContain('Corrective Actions')
    expect(prompt).toContain('Preventive Actions')
    expect(prompt).toContain('Automation Status')
  })

  it('contains the description text', () => {
    const prompt = buildRcaPrompt(baseContext)
    expect(prompt).toContain('402 error')
  })

  it('contains comment content', () => {
    const prompt = buildRcaPrompt(baseContext)
    expect(prompt).toContain('currency code validation')
  })

  it('contains PR title and URL', () => {
    const prompt = buildRcaPrompt(baseContext)
    expect(prompt).toContain('fix: accept non-USD currencies')
    expect(prompt).toContain('https://github.com/org/repo/pull/200')
  })

  it('contains PR changed files when available', () => {
    const prompt = buildRcaPrompt(baseContext)
    expect(prompt).toContain('src/payment/processor.js')
  })

  it('handles context with no PRs or comments gracefully', () => {
    const minimal = {
      ...baseContext,
      comments: [],
      prLinks: [],
      prUrls: [],
      prDetails: [],
    }
    expect(() => buildRcaPrompt(minimal)).not.toThrow()
  })

  it('instructs minimum 3 Five Whys levels', () => {
    const prompt = buildRcaPrompt(baseContext)
    expect(prompt).toMatch(/3|three/i)
  })
})
