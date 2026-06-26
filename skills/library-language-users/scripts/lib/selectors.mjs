// skills/library-language-users/scripts/lib/selectors.mjs
//
// Confirmed live against MicroStrategy Library 11.6.0700 (2026-06-26). The whole flow uses
// stable data-feature-id hooks / CSS (NOT agent-browser `find role`, which doesn't match
// MSTR's custom widgets reliably and races the menu animation):
//  - login form: #username / #password / #loginButton
//  - a first-run onboarding carousel overlays the home for brand-new users (Skip button)
//  - preferences open via the Account menu, then the Preferences item
//  - My Language is a custom combobox; its option's data-value equals the language's REST id
export const LIBRARY_PREFS = {
  // login (stable)
  username: '#username',
  password: '#password',
  loginButton: '#loginButton',
  // home is slow to render; wait until the Account control exists
  homeReadyFn: '!!document.querySelector(\'[data-feature-id="navbar-account"]\')',
  // first-run onboarding overlay (best-effort dismissal)
  onboardingSkip: 'button[class*="OnboardingCarousel"]',
  // account menu -> preferences (the home is slow to become interactive, so the menu
  // open is polled until the preferences item actually appears)
  accountButton: '[data-feature-id="navbar-account"]',
  preferencesItem: '[data-feature-id="account-preferences-select"]',
  prefItemPresentJs: '!!document.querySelector(\'[data-feature-id="account-preferences-select"]\')',
  // My Language control
  languageSelect: '[data-feature-id="account-preferences-language-select"]',
  languageOptionPrefix: '[data-feature-id="account-preferences-language-option"]',
  saveButton: '[data-feature-id="account-preferences-save"]',
}
