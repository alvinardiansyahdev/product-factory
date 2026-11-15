# Topic scoring is hybrid: scripts compute what they can, agents must cite

A single LLM ranking Topics would be unverifiable. Research Backing and Evidence Quality are computed by scripts from the Sources; Pain Intensity, Buying Intent, Market Demand, Competition Gap, Specificity, and Reachability are scored 1–5 by an agent that must cite existing source ids for every score; the weighted total and the Verdict are computed by script. Default weights: Pain Intensity 25, Buying Intent 20, Reachability 15, Market Demand 10, Competition Gap 10, Research Backing 10, Specificity 5, Evidence Quality 5. Pleasure-only Topics, Topics outside the Wealth/Health/Relationship pillars, and YMYL Topics ([ADR 0006](0006-ymyl-banned.md)) are skipped before scoring.

## Amendment 2026-11-12: Reachability

Owner decision. Marketplace listings rarely sell on their own; buyers mostly come from an audience someone already has. Market Demand says buyers exist; Reachability says we can get the product in front of them: named creators, communities, newsletters, or search channels that reach this audience, cited by source id. It takes 15 points: 5 each from Market Demand, Competition Gap, and Specificity (Specificity is also shaped when Topics are generated).


## Amendment 2026-11-15: Reachability measured from YouTube creators

Owner decision after the first "freelancers" run, where no Topic reached the build bar. Whop and Gumroad shelves proved weak evidence: most shops showed 0–11 members, so a sparse shelf proves neither a gap nor a lack of buyers. Reachability now takes 20 points and Competition Gap 5. A script step reads YouTube videos on each of the top 10 Topics' problems and the subscriber counts of the channels behind them (YouTube Data API), and the rescore pass may lift Reachability and Market Demand from these platform measurements. The build bar (3.5) stays until a rerun shows whether measured reach moves the totals.
