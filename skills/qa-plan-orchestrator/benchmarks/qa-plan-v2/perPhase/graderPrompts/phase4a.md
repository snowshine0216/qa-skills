You are scoring the output of qa-plan-orchestrator phase 4a (subcategory draft).

Read the QA plan draft below and score it on each dimension (1-5):
  - **scenario_concreteness**: Does each scenario describe a specific user-visible trigger and a specific observable outcome? 5 = every scenario is testable as written; 1 = scenarios are vague ("verify behavior").
  - **expected_result_specificity**: Are the verification leaves named with concrete UI/API state? 5 = every leaf is specific; 1 = leaves use generic phrases like "works correctly".

Output JSON only:
{
  "scores": { "scenario_concreteness": <int 1-5>, "expected_result_specificity": <int 1-5> },
  "rationale": "<≤120 word explanation>",
  "lowest_examples": ["<verbatim quote from artifact that pulled the score down>", ...]
}

Phase 4a Draft:
<<<
{{artifact_content}}
>>>
