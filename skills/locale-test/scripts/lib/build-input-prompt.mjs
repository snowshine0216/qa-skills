/**
 * Pure: build the AI input-generation prompt for a locale.
 * @param {{ locale: string, language: string, numberFormat: string, datetimeFormat1: string }} localeEntry
 * @returns {string}
 */
export function buildInputPrompt({ locale, language, numberFormat, datetimeFormat1, datetimeFormat2 }) {
  return `You are a locale formatting expert.

For the locale **${locale}** (${language}), generate one sample value for each of the following prompt types that a user would type into a MicroStrategy dashboard prompt input field.

Format rules:
- Number format: \`${numberFormat}\` (use this exact separator style)
- Datetime format 1 (prompt input + grid display): \`${datetimeFormat1}\`
- Datetime format 2 (reprompt input): \`${datetimeFormat2}\`

Requirements:
- The number must be exactly **12344.44** formatted per the number format above (do not change the numeric value, only apply the locale separator style)
- datetimeValue MUST be **May 15, 2022 9:01:15 PM** formatted exactly per \`${datetimeFormat1}\`
- datetimeValue2 MUST be **May 16, 2022 9:01:15 PM** formatted exactly per \`${datetimeFormat2}\`

Respond with ONLY a JSON object — no explanation, no markdown fences:
{
  "numberValue": "<value formatted per ${numberFormat}>",
  "datetimeValue": "<May 15 2022 9:01:15 PM formatted per ${datetimeFormat1}>",
  "datetimeValue2": "<May 16 2022 9:01:15 PM formatted per ${datetimeFormat2}>"
}`
}
