export function scorePlanSize(planMarkdown) {
  const text = String(planMarkdown || '')
  return { scenarioCount: (text.match(/<P\d+>/g) || []).length, bytes: Buffer.byteLength(text) }
}
