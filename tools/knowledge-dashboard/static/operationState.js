const errorMessage = error => error instanceof Error ? error.message : String(error)

export const clearOperationError = (state, source) => {
  if (state.errorSource !== source) return state
  return { ...state, error: '', errorSource: '' }
}

export const setOperationError = (state, source, error) => ({ ...state, error: errorMessage(error), errorSource: source })
