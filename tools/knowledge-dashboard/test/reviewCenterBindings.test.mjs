// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { bindReviewCenter } from '../static/reviewCenterBindings.js'

const tabs = selected => `<button id="review-center-tab-queue" data-action="review-center-tab" data-tab="queue">Queue</button>
  <button id="review-center-tab-feedback" data-action="review-center-tab" data-tab="feedback"${selected === 'feedback' ? ' aria-selected="true"' : ''}>Feedback</button>
  <button id="review-center-tab-decisions" data-action="review-center-tab" data-tab="decisions">Decision history</button>`

describe('Review Center bindings', () => {
  it('routes direct actions and rationale from DOM-safe identity fields', () => {
    document.body.innerHTML = `<textarea data-action="inline-review-action" data-surface="queue" data-id="proposal:one" data-digest="sha256:one" data-status="needs-review" data-version="3"></textarea>
      <button data-action="inline-review-action" data-review-action="approve" data-surface="queue" data-id="proposal:one" data-digest="sha256:one" data-status="needs-review" data-version="3">Approve</button>
      <button data-action="inline-review-retry" data-surface="queue" data-id="proposal:one" data-digest="sha256:one">Retry</button>`
    const controller = {
      toggleQueueContent: vi.fn(), retryQueueContent: vi.fn(), updateInlineRationale: vi.fn(),
      submitInlineAction: vi.fn(), retryInlineAction: vi.fn(),
    }
    const bindings = bindReviewCenter({ controller, document })

    expect(bindings.click({ dataset: { action: 'review-center-expand', id: 'proposal:one', digest: 'sha256:one' } })).toBe(true)
    expect(bindings.click({ dataset: { action: 'review-center-retry-preview', id: 'proposal:one', digest: 'sha256:one' } })).toBe(true)
    const rationale = document.querySelector('textarea')
    rationale.value = 'Scoped rationale'
    const approve = document.querySelector('[data-review-action="approve"]')
    const retry = document.querySelector('[data-action="inline-review-retry"]')
    expect(bindings.click(rationale)).toBe(false)
    expect(bindings.click(approve)).toBe(true)
    expect(bindings.click(retry)).toBe(true)
    expect(bindings.input({ target: rationale })).toBe(true)

    expect(controller.toggleQueueContent).toHaveBeenCalledWith('proposal:one', 'sha256:one')
    expect(controller.retryQueueContent).toHaveBeenCalledWith('proposal:one', 'sha256:one')
    expect(controller.updateInlineRationale).toHaveBeenCalledWith('queue', 'proposal:one', 'sha256:one', 'Scoped rationale')
    expect(controller.submitInlineAction).toHaveBeenCalledWith({
      surface: 'queue', artifactId: 'proposal:one', action: 'approve',
      digest: 'sha256:one', status: 'needs-review', version: 3,
    })
    expect(controller.retryInlineAction).toHaveBeenCalledWith({ surface: 'queue', artifactId: 'proposal:one', digest: 'sha256:one' })
    expect(approve.dataset.inlineKey).toBeUndefined()
  })

  it('moves focus to the freshly rendered tab after keyboard selection', () => {
    document.body.innerHTML = `<div id="tabs">${tabs('queue')}</div>`
    const controller = { selectTab: vi.fn() }
    const bindings = bindReviewCenter({ controller, document })
    const oldQueue = document.querySelector('#review-center-tab-queue')
    const oldFeedback = document.querySelector('#review-center-tab-feedback')
    oldFeedback.addEventListener('click', () => {
      controller.selectTab('feedback')
      document.querySelector('#tabs').innerHTML = tabs('feedback')
    })
    oldQueue.focus()

    expect(bindings.keydown({
      target: oldQueue, key: 'ArrowRight', preventDefault: vi.fn(),
    })).toBe(true)

    expect(controller.selectTab).toHaveBeenCalledWith('feedback')
    expect(document.activeElement).toBe(document.querySelector('#review-center-tab-feedback'))
    expect(document.activeElement).not.toBe(oldFeedback)
  })
})
