You are scoring the output of qa-plan-orchestrator phase 4b (top-category draft).

Read the QA plan draft below and score it on each dimension (1-5):
  - **layer_naming_quality**: Are the top-layer labels canonical (EndToEnd, Core Functional Flows, etc.) and used consistently? 5 = perfect canonical use; 1 = invented or mixed naming.
  - **scenario_distribution_balance**: Are scenarios distributed sensibly across layers? 5 = each layer has the right amount of coverage; 1 = one layer is overloaded while others are nearly empty.

Output JSON only:
{
  "scores": { "layer_naming_quality": <int 1-5>, "scenario_distribution_balance": <int 1-5> },
  "rationale": "<≤120 word explanation>",
  "lowest_examples": ["<verbatim quote from artifact that pulled the score down>", ...]
}

Phase 4b Draft:
<<<
{{artifact_content}}
>>>
