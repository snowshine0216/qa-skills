// Pure: read and write the orchestrator-dispatch envelope on a spawn request.
// `dispatch` is canonical; `openclaw` is a read-only alias so existing manifests
// keep working until their builders migrate.

/** Pure: the request's dispatch envelope, falling back to the openclaw alias. */
export function dispatchOf(request) {
  return request?.dispatch ?? request?.openclaw ?? {}
}

/**
 * Pure: a new request whose envelope is `dispatch`. Used by writers that should
 * not emit the deprecated alias. Omits unused optional keys.
 */
export function buildDispatchRequest({ agentName, args, env, requires_env } = {}) {
  return {
    dispatch: {
      ...(agentName !== undefined ? { agentName } : {}),
      args: args ?? {},
      ...(env !== undefined ? { env } : {}),
      ...(requires_env !== undefined ? { requires_env } : {}),
    },
  }
}

/**
 * Pure: a copy of `request` whose readable envelope is `dispatch`, copied from
 * `openclaw` when needed. Does not mutate the input.
 */
export function withCanonicalDispatch(request) {
  const source = request && typeof request === 'object' ? request : {}
  return { ...source, dispatch: dispatchOf(source) }
}
