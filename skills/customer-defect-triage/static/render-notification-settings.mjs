const escape = (value) => String(value ?? '').replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')

const dateLabel = (value) => {
  if (!value || !Number.isFinite(Date.parse(value))) return 'Unavailable'
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Shanghai',
    dateStyle: 'long', timeStyle: 'short' }).format(new Date(value))
}

export const renderNotificationSettings = ({ settings, error, saving = false } = {}) => {
  if (error || !settings) return `
    <section class="notification-settings" aria-labelledby="notification-settings-title">
      <div><h2 id="notification-settings-title">Reminder delivery</h2>
        <p class="notification-settings-error" role="status">${escape(error || 'Loading shared settings…')}</p></div>
      <label class="notification-setting"><input type="checkbox" disabled aria-label="No progress 14 day reminder">
        <span>No progress ≥14 days</span></label>
    </section>`
  return `
    <section class="notification-settings" aria-labelledby="notification-settings-title">
      <div class="notification-settings-copy"><h2 id="notification-settings-title">Reminder delivery</h2>
        <p>Every 14 days · next ${escape(dateLabel(settings.nextReminderAt))} Asia/Shanghai</p></div>
      <label class="notification-setting">
        <input type="checkbox" data-notification-setting aria-label="No progress 14 day reminder"
          ${settings.noProgressEnabled ? 'checked' : ''} ${saving ? 'disabled' : ''}>
        <span>No progress ≥14 days</span>
      </label>
      <p class="notification-settings-status" data-settings-status role="status" aria-live="polite">${saving ? 'Saving…' : 'Shared for this service'}</p>
    </section>`
}
