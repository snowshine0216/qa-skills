// Dark (Strategy default) / light theme toggle. Storage is a per-viewer convenience only;
// every access is guarded so a blocked or empty storage still renders the dark theme.
const KEY = 'qa-scorecard-theme';

const readTheme = () => {
  try {
    return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
};

const saveTheme = (theme) => {
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    /* storage unavailable: the choice lasts for this page view only */
  }
};

const applyTheme = (button, theme) => {
  document.documentElement.dataset.theme = theme;
  button.setAttribute('aria-pressed', String(theme === 'light'));
};

export const initTheme = (button) => {
  applyTheme(button, readTheme());
  button.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    saveTheme(next);
    applyTheme(button, next);
  });
};
