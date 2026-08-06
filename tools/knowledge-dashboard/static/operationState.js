const errorMessage = error => error instanceof Error ? error.message : String(error)

export const clearOperationError = (state, source) => {
  if (state.errorSource !== source) return state
  return { ...state, error: '', errorSource: '' }
}

export const setOperationError = (state, source, error) => ({ ...state, error: errorMessage(error), errorSource: source })

export const runOwnedOperation = async ({ source, getState, commit, load, apply }) => {
  const started = clearOperationError(getState(), source)
  if (started !== getState()) commit(started)
  try {
    const result = await load()
    commit(clearOperationError(apply(getState(), result), source))
    return result
  } catch (error) {
    commit(setOperationError(getState(), source, error))
    return null
  }
}
