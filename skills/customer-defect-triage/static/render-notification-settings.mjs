const escape = (value) => String(value ?? '').replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const dateLabel = (value) => {
  if (!value || !Number.isFinite(Date.parse(value))) return 'Unavailable'
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Shanghai',
    dateStyle: 'long', timeStyle: 'short' }).format(new Date(value))
}
const QUEUES = [
  ['noProgressEnabled', 'No progress ≥14 days', 'No progress 14 day reminder'],
  ['humanReviewEnabled', 'Needs AI or human schedule', 'Needs AI or human schedule reminder'],
]
const control = ([key, label, accessible], settings, disabled) => `<label class="notification-setting">
  <input type="checkbox" data-notification-setting="${key}" aria-label="${accessible}"
    ${settings?.[key] ? 'checked' : ''} ${disabled ? 'disabled' : ''}>
  <span>${label}<small data-setting-date="${key}">${settings
    ? settings[key] ? `Next ${escape(dateLabel(settings.nextReminderAt))} Asia/Shanghai` : 'OFF · no scheduled delivery'
    : 'Saved state unavailable'}</small></span></label>`
export const renderNotificationSettings = ({ settings, error, saving = false } = {}) => `
  <section class="notification-settings" aria-labelledby="notification-settings-title">
    <div class="notification-settings-copy"><h2 id="notification-settings-title">Reminder delivery</h2>
      <p>Every 14 days · Monday 09:00 Asia/Shanghai</p></div>
    ${QUEUES.map((queue) => control(queue, settings, saving || Boolean(error) || !settings)).join('')}
    <p class="notification-settings-status ${error ? 'notification-settings-error' : ''}" data-settings-status role="status" aria-live="polite">${escape(error || (saving ? 'Saving…' : settings ? 'Shared for this service' : 'Loading shared settings…'))}</p>
  </section>`
