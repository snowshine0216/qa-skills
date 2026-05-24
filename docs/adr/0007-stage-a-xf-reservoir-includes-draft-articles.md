# Stage A XF reservoir includes draft and published articles

During the Phase 4.5 default-on rollout, the XF reservoir includes `status: draft` and `status: published` articles and excludes `status: deprecated`. This intentionally relaxes ADR-0004's published-only retrieval rule so the checked-in draft corpus can be evaluated without mass promotion.

Draft status remains visible in the audit table. Human promotion still represents confidence, and deprecation remains the mechanism that removes superseded articles from the reservoir.
