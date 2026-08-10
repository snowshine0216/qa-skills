// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { bindReviewCenter } from '../static/reviewCenterBindings.js'

const tabs = selected => `<button id="review-center-tab-queue" data-action="review-center-tab" data-tab="queue">Queue</button>
  <button id="review-center-tab-feedback" data-action="review-center-tab" data-tab="feedback"${selected === 'feedback' ? ' aria-selected="true"' : ''}>Feedback</button>
  <button id="review-center-tab-decisions" data-action="review-center-tab" data-tab="decisions">Decision history</button>`

describe('Review Center bindings', () => {
  it('routes inline preview and rationale controls without changing review actions', () => {
    const controller = {
      toggleQueueContent: vi.fn(), retryQueueContent: vi.fn(), updateInlineRationale: vi.fn(), openActionDialog: vi.fn(),
    }
    const bindings = bindReviewCenter({ controller, document })

    expect(bindings.click({ dataset: { action: 'review-center-expand', id: 'proposal:one', digest: 'sha256:one' } })).toBe(true)
    expect(bindings.click({ dataset: { action: 'review-center-retry-preview', id: 'proposal:one', digest: 'sha256:one' } })).toBe(true)
    const approve = { dataset: { action: 'review-center-action', id: 'proposal:one', reviewAction: 'approve', inlineKey: 'proposal:one\u0000sha256:one' } }
    expect(bindings.click(approve)).toBe(true)
    expect(bindings.input({ target: { id: '', dataset: { action: 'review-center-rationale', id: 'proposal:one', digest: 'sha256:one' }, value: 'Scoped rationale' } })).toBe(true)

    expect(controller.toggleQueueContent).toHaveBeenCalledWith('proposal:one', 'sha256:one')
    expect(controller.retryQueueContent).toHaveBeenCalledWith('proposal:one', 'sha256:one')
    expect(controller.updateInlineRationale).toHaveBeenCalledWith('proposal:one', 'sha256:one', 'Scoped rationale')
    expect(controller.openActionDialog).toHaveBeenCalledWith(approve, 'proposal:one', 'approve', 'proposal:one\u0000sha256:one')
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
