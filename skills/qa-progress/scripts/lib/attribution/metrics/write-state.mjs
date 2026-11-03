// Whether the owner's requested Jira label write is still outstanding for one issue row.
// 'none' = no write was requested; 'applied' = every requested label is now on the issue; 'pending' otherwise.
export function writeStateOf(issue, answer) {
  const requested = answer?.snapshot?.labelWrite?.labels
  if (!Array.isArray(requested) || !requested.length) return 'none'
  const labels = issue.labels ?? []
  return requested.every(label => labels.includes(label)) ? 'applied' : 'pending'
}
