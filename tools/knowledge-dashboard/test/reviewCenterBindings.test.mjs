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
      bindingKey: {
        surface: 'queue', artifactId: 'proposal:one', digest: 'sha256:one', status: 'needs-review', version: 3,
      },
    })
    expect(controller.retryInlineAction).toHaveBeenCalledWith({ bindingKey: {
      surface: 'queue', artifactId: 'proposal:one', digest: 'sha256:one', status: undefined, version: undefined,
    } })
    expect(Object.isFrozen(controller.submitInlineAction.mock.calls[0][0].bindingKey)).toBe(true)
    expect(Object.isFrozen(controller.retryInlineAction.mock.calls[0][0].bindingKey)).toBe(true)
    expect(approve.dataset.inlineKey).toBeUndefined()
  })

  it.each(['review-center-action', 'confirm-review-action', 'refresh-review-action'])(
    'does not route the removed %s confirmation path', action => {
      const controller = { openActionDialog: vi.fn(), confirmAction: vi.fn(), refreshStale: vi.fn() }
      const bindings = bindReviewCenter({ controller, document })

      expect(bindings.click({ dataset: { action, id: 'proposal:one', reviewAction: 'approve' } })).toBe(false)
      expect(controller.openActionDialog).not.toHaveBeenCalled()
      expect(controller.confirmAction).not.toHaveBeenCalled()
      expect(controller.refreshStale).not.toHaveBeenCalled()
    },
  )

  it('preserves a missing projected version instead of coercing it to zero', () => {
    const controller = { submitInlineAction: vi.fn() }
    const bindings = bindReviewCenter({ controller, document })
    const button = document.createElement('button')
    Object.assign(button.dataset, {
      action: 'inline-review-action', reviewAction: 'approve', surface: 'inventory',
      id: 'proposal:one', digest: 'sha256:one', status: 'needs-review', version: '',
    })

    expect(bindings.click(button)).toBe(true)
    expect(controller.submitInlineAction).toHaveBeenCalledWith(expect.objectContaining({
      bindingKey: expect.objectContaining({ version: undefined }),
    }))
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
