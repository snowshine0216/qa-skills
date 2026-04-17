You are scoring the output of qa-plan-orchestrator phase 6 (quality refactor).

Read the final QA plan draft below and score it on each dimension (1-5):
  - **overall_polish**: Does the plan read as a single, coherent, ready-to-run QA document? 5 = polished; 1 = inconsistent voice or fragmentary.
  - **executable_step_quality**: Are action steps atomic single operations that a tester could execute without interpretation? 5 = every step is unambiguous; 1 = steps compress multiple operations or assume knowledge.

Output JSON only:
{
  "scores": { "overall_polish": <int 1-5>, "executable_step_quality": <int 1-5> },
  "rationale": "<≤120 word explanation>",
  "lowest_examples": ["<verbatim quote from artifact that pulled the score down>", ...]
}

Phase 6 Final Draft:
<<<
{{artifact_content}}
>>>
