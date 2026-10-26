import { JSDOM } from 'jsdom'
import { expect, it } from 'vitest'
import { renderNotificationSettings } from '../../../static/render-notification-settings.mjs'

it('renders independently saved labeled switches and dates for both reminder queues', () => {
  const document = new JSDOM(renderNotificationSettings({ settings: {
    noProgressEnabled: false, humanReviewEnabled: true, nextReminderAt: '2026-11-23T01:00:00.000Z',
  } })).window.document
  const inputs = document.querySelectorAll('input[data-notification-setting]')
  expect(inputs).toHaveLength(2)
  expect(inputs[0].checked).toBe(false)
  expect(inputs[1].checked).toBe(true)
  expect(inputs[1].dataset.notificationSetting).toBe('humanReviewEnabled')
  expect(inputs[1].getAttribute('aria-label')).toBe('Needs AI or human schedule reminder')
  expect(document.body.textContent).toContain('Needs AI or human schedule')
  expect(document.body.textContent).toContain('23 November 2026')
})
