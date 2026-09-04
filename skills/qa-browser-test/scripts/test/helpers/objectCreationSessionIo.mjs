// Test-only: fake Stage 5 session I/O so completion-path unit tests never call
// playwright-cli close/list. Production still throws SESSION_NOT_GONE when a
// live closer returns !ok || !gone.
export const sessionIoStubs = (overrides = {}) => ({
  authenticateObjectSessions: async () => [],
  closeObjectSessionBeforeRetry: async () => ({ ok: true, gone: true }),
  closeObjectSessions: async () => [],
  ...overrides,
})
