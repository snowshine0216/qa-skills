// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { bindReviewCenter } from '../static/reviewCenterBindings.js'

const tabs = selected => `<button id="review-center-tab-queue" data-action="review-center-tab" data-tab="queue">Queue</button>
  <button id="review-center-tab-feedback" data-action="review-center-tab" data-tab="feedback"${selected === 'feedback' ? ' aria-selected="true"' : ''}>Feedback</button>
  <button id="review-center-tab-decisions" data-action="review-center-tab" data-tab="decisions">Decision history</button>`

describe('Review Center bindings', () => {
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
