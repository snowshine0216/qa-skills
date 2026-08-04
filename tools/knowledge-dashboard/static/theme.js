export const THEME_STORAGE_KEY = 'qa-knowledge-dashboard-theme'

export const normalizeTheme = value => value === 'light' ? 'light' : 'dark'

export const nextTheme = theme => normalizeTheme(theme) === 'dark' ? 'light' : 'dark'

export const themeToggleLabel = theme => `Switch to ${nextTheme(theme)} theme`

export const readStoredTheme = storage => {
  try { return normalizeTheme(storage?.getItem(THEME_STORAGE_KEY)) } catch { return 'dark' }
}

export const writeStoredTheme = (storage, theme) => {
  try { storage?.setItem(THEME_STORAGE_KEY, normalizeTheme(theme)); return true } catch { return false }
}

export const readThemePreference = scope => {
  try { return readStoredTheme(scope?.localStorage) } catch { return 'dark' }
}

export const writeThemePreference = (scope, theme) => {
  try { return writeStoredTheme(scope?.localStorage, theme) } catch { return false }
}

export const applyTheme = (root, theme) => {
  const normalized = normalizeTheme(theme)
  root.dataset.theme = normalized
  return normalized
}
