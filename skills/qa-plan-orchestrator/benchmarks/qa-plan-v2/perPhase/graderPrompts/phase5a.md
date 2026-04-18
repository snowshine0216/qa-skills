You are scoring the output of qa-plan-orchestrator phase 5a (review notes).

Read the review notes below and score it on each dimension (1-5):
  - **review_note_actionability**: Could a reader fix every finding using just the notes? 5 = each finding tells the writer exactly what to add or change; 1 = findings are vague.
  - **criteria_citation_quality**: Do the notes cite specific sections of the draft and specific source artifacts? 5 = every finding has a concrete reference; 1 = findings hand-wave.

Output JSON only:
{
  "scores": { "review_note_actionability": <int 1-5>, "criteria_citation_quality": <int 1-5> },
  "rationale": "<≤120 word explanation>",
  "lowest_examples": ["<verbatim quote from artifact that pulled the score down>", ...]
}

Review Notes:
<<<
{{artifact_content}}
>>>
