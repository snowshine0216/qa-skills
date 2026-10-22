import { saveNotificationSettings } from './api.js'

export const saveReminderSetting = async ({ input, current, announce }) => {
  const key = input.dataset.notificationSetting || 'noProgressEnabled'
  const controls = [...document.querySelectorAll('[data-notification-setting]')]
  controls.forEach((control) => { control.disabled = true })
  const status = document.querySelector('[data-settings-status]')
  if (status) status.textContent = 'Saving shared preference…'
  const result = await saveNotificationSettings({ expectedRevision: current.revision,
    [key]: input.checked })
  if (result.response?.ok && result.body) {
    input.checked = result.body[key]
    controls.forEach((control) => { control.disabled = false })
    if (status) status.textContent = 'Saved for all clients'
    announce('Reminder setting saved for all clients.')
    return result.body
  }
  if (result.response?.status === 409 && result.body?.current) {
    input.checked = result.body.current[key]
    if (status) status.textContent = 'Changed in another session. Current setting loaded; retry your change.'
    announce('Another session changed this setting. The current shared value has been loaded.')
  } else {
    input.checked = current[key]
    if (status) status.textContent = 'Save failed. The shared setting remains unchanged.'
    announce('Reminder setting save failed. The shared setting remains unchanged.')
  }
  controls.forEach((control) => { control.disabled = false })
  return result.response?.status === 409 ? result.body.current : current
}

export const settingsStateOf = (result) => ({
  notificationSettings: result.response?.ok ? result.body : null,
  notificationSettingsError: result.response?.ok ? null
    : result.body?.error === 'notification_settings_unavailable'
      ? 'Shared reminder settings are unavailable. Delivery is paused until storage is repaired.'
      : 'Could not load shared reminder settings. Reload to try again.',
})

export const paintSavedSettings = (paint, input) => {
  const key = input.dataset.notificationSetting
  const copy = document.querySelector('[data-settings-status]')?.textContent
  paint()
  const status = document.querySelector('[data-settings-status]')
  if (status && copy) status.textContent = copy
  document.querySelector(`[data-notification-setting="${key}"]`)?.focus()
}
