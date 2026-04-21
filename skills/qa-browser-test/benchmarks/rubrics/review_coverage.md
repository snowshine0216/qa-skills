You are scoring the output of qa-browser-test stage 5 (test plan review).

Read the reviewed test_progress.md below and score it on each dimension (1-5):
  - **issue_identification**: Did the reviewer identify all missing, ambiguous, or untestable steps? 5 = all gaps flagged with actionable feedback; 1 = review is superficial or silent on defects.
  - **actionability**: Are reviewer comments specific enough to act on? 5 = every comment maps to a concrete change; 1 = comments are vague ("improve coverage").

Output JSON only:
{
  "scores": { "issue_identification": <int 1-5>, "actionability": <int 1-5> },
  "rationale": "<≤120 word explanation>",
  "lowest_examples": ["<verbatim quote from artifact that pulled the score down>", ...]
}

Reviewed test_progress.md:
<<<
{{artifact_content}}
>>>
