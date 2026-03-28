import { describe, it, expect } from 'vitest'
import { buildExplanationPrompt } from '../scripts/lib/build-explanation-prompt.mjs'

const baseContext = {
  issueKey: 'PROJ-456',
  summary: 'Login button unresponsive after password reset',
  status: 'In Progress',
  priority: 'Critical',
  assignee: 'Dave',
  reporter: 'Eve',
  labels: ['auth', 'critical'],
  components: ['Authentication'],
  descriptionText: 'After a password reset, clicking Login does nothing.',
  comments: [
    { author: 'Dave', created: '2024-03-01', bodyText: 'Reproduced on Chrome 122.' },
  ],
  prLinks: [{ url: 'https://github.com/org/repo/pull/77', title: 'fix: login handler' }],
}

describe('buildExplanationPrompt', () => {
  it('contains the issue key', () => {
    const prompt = buildExplanationPrompt(baseContext)
    expect(prompt).toContain('PROJ-456')
  })

  it('contains the summary', () => {
    const prompt = buildExplanationPrompt(baseContext)
    expect(prompt).toContain('Login button unresponsive after password reset')
  })

  it('contains description text', () => {
    const prompt = buildExplanationPrompt(baseContext)
    expect(prompt).toContain('After a password reset')
  })

  it('contains comment author and body', () => {
    const prompt = buildExplanationPrompt(baseContext)
    expect(prompt).toContain('Dave')
    expect(prompt).toContain('Reproduced on Chrome 122')
  })

  it('contains PR link URL', () => {
    const prompt = buildExplanationPrompt(baseContext)
    expect(prompt).toContain('https://github.com/org/repo/pull/77')
  })

  it('instructs LLM to produce the 4 required sections', () => {
    const prompt = buildExplanationPrompt(baseContext)
    expect(prompt).toContain('What Happened')
    expect(prompt).toContain('Reproduction Steps')
    expect(prompt).toContain('Actual Result')
    expect(prompt).toContain('Expected Result')
  })

  it('handles context with no comments or PRs', () => {
    const minimal = { ...baseContext, comments: [], prLinks: [], descriptionText: '' }
    expect(() => buildExplanationPrompt(minimal)).not.toThrow()
  })
})
