const errorMessage = error => error instanceof Error ? error.message : String(error)

export const clearOperationError = state => ({ ...state, error: '' })

export const setOperationError = (state, error) => ({ ...state, error: errorMessage(error) })
