import { saveNotificationSettings } from './api.js'

export const saveReminderSetting = async ({ input, current, announce }) => {
  input.disabled = true
  const status = document.querySelector('[data-settings-status]')
  if (status) status.textContent = 'Saving shared preference…'
  const result = await saveNotificationSettings({ expectedRevision: current.revision,
    noProgressEnabled: input.checked })
  if (result.response?.ok && result.body) {
    input.checked = result.body.noProgressEnabled
    input.disabled = false
    if (status) status.textContent = 'Saved for all clients'
    announce('No progress reminder setting saved for all clients.')
    return result.body
  }
  if (result.response?.status === 409 && result.body?.current) {
    input.checked = result.body.current.noProgressEnabled
    if (status) status.textContent = 'Changed in another session. Current setting loaded; retry your change.'
    announce('Another session changed this setting. The current shared value has been loaded.')
  } else {
    input.checked = current.noProgressEnabled
    if (status) status.textContent = 'Save failed. The shared setting remains unchanged.'
    announce('Reminder setting save failed. The shared setting remains unchanged.')
  }
  input.disabled = false
  return result.response?.status === 409 ? result.body.current : current
}

export const settingsStateOf = (result) => ({
  notificationSettings: result.response?.ok ? result.body : null,
  notificationSettingsError: result.response?.ok ? null
    : result.body?.error === 'notification_settings_unavailable'
      ? 'Shared reminder settings are unavailable. Delivery is paused until storage is repaired.'
      : 'Could not load shared reminder settings. Reload to try again.',
})
