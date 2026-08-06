const calls = (state) => Array.isArray(state?.completed_calls) ? state.completed_calls : []

export function initialWorkflowState(profile) {
  return Object.freeze({
    profile_id: profile.profile_id,
    call_sequence: Object.freeze([...profile.call_sequence]),
    completed_calls: Object.freeze([]),
    invalid: false,
  })
}

export function validateStaticWorkflow(profile, state) {
  const completed = calls(state)
  const prefix = profile.call_sequence.slice(0, completed.length)
  const actual = completed.map(({ responsibility }) => responsibility)
  const violations = []
  if (state?.profile_id !== profile.profile_id) violations.push('workflow profile identity mismatch')
  if (JSON.stringify(state?.call_sequence) !== JSON.stringify(profile.call_sequence)) violations.push('workflow call sequence mutated')
  if (completed.length > profile.call_budget) violations.push('completed calls exceed the pinned call budget')
  if (JSON.stringify(actual) !== JSON.stringify(prefix)) violations.push('completed calls do not match the pinned profile prefix')
  if (completed.some((row, index) => row.sequence_index !== index)) violations.push('completed call sequence indices are not contiguous')
  if (state?.invalid === true) violations.push('trial is invalid and cannot advance')
  return violations
}

export function nextStaticCall(profile, state) {
  const violations = validateStaticWorkflow(profile, state)
  if (violations.length > 0) throw new Error(violations.join('; '))
  const used = calls(state).length
  if (used === profile.call_sequence.length) {
    return { complete: true, calls_used: used, calls_remaining: 0 }
  }
  return {
    complete: false,
    responsibility: profile.call_sequence[used],
    sequence_index: used,
    calls_used: used,
    calls_remaining: profile.call_sequence.length - used,
  }
}

export function recordStaticCompletion(profile, state, completion) {
  const next = nextStaticCall(profile, state)
  if (next.complete) throw new Error('static workflow is already complete; retry is forbidden')
  if (completion?.responsibility !== next.responsibility || completion?.sequence_index !== next.sequence_index) {
    throw new Error(`expected ${next.responsibility} at sequence index ${next.sequence_index}; retry, reorder, add, and skip are forbidden`)
  }
  return Object.freeze({
    ...state,
    completed_calls: Object.freeze([...calls(state), Object.freeze({
      responsibility: completion.responsibility,
      sequence_index: completion.sequence_index,
      manifest_path: completion.manifest_path ?? null,
      receipt_path: completion.receipt_path ?? null,
    })]),
  })
}
