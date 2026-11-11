# Topic scoring is hybrid: scripts compute what they can, agents must cite

A single LLM ranking Topics would be unverifiable. Research Backing and Evidence Quality are computed by scripts from the Sources; Pain Intensity, Buying Intent, Market Demand, Competition Gap, Specificity, and Reachability are scored 1–5 by an agent that must cite existing source ids for every score; the weighted total and the Verdict are computed by script. Default weights: Pain Intensity 25, Buying Intent 20, Reachability 15, Market Demand 10, Competition Gap 10, Research Backing 10, Specificity 5, Evidence Quality 5. Pleasure-only Topics, Topics outside the Wealth/Health/Relationship pillars, and YMYL Topics ([ADR 0006](0006-ymyl-banned.md)) are skipped before scoring.

## Amendment 2026-11-12: Reachability

Owner decision. Marketplace listings rarely sell on their own; buyers mostly come from an audience someone already has. Market Demand says buyers exist; Reachability says we can get the product in front of them: named creators, communities, newsletters, or search channels that reach this audience, cited by source id. It takes 15 points: 5 each from Market Demand, Competition Gap, and Specificity (Specificity is also shaped when Topics are generated).

