(() => {
  try {
    const theme = globalThis.localStorage?.getItem('qa-knowledge-dashboard-theme')
    if (theme === 'dark' || theme === 'light') document.documentElement.dataset.theme = theme
  } catch {}
})()
