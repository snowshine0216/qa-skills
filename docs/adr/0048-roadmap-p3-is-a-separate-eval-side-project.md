# Roadmap P3 (cost against quality, pass@k) is a separate eval side project outside qa-progress

Status: Proposed (T13, 2026-10-20 UTC+8). Spec: T13 spec (qa-progress measures confirmed PRs, AI closes and RCAs).

P3 needs turns, tokens and cost per fix run, and qa-progress no longer captures them (ADR-0044). The owner kept P3 as its own side project with its own replay harness and data capture (D16). qa-progress takes no usage, model or effort fields, and P3 never reads the qa-progress store for cost.
**Consequences:** the roadmap's P0/P1 evidence list changes to PR-based evidence, and P3 states its own data source.
