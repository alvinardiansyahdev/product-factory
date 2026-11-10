# Evidence tiers decide what may support a claim

The products are written without a subject-matter expert, so trust comes from the evidence alone. Sources are tiered T1 (official guideline, systematic review, meta-analysis) to T5 (community content); T5 may support Pain Points and buyer language but never a factual claim in a Product, and every Section's research must look for contradicting evidence.

The YMYL part of this decision (YMYL allowed with T1–T2 only, a Safety Check, and a disclaimer) is superseded by [ADR 0006](0006-ymyl-banned.md): YMYL Topics are not built at all.

Amendment (2026-11-10, owner approved): a tier only counts once it is known, not guessed. Each Source records who set its tier: PubMed's curated publication types, a heuristic (title, abstract, database type; 82% accurate on PubMed ground truth), the source-vetter agent after reading the Source, or the owner. A Source whose tier is still heuristic may not back a claim in a Product until the source-vetter or the owner confirms it; the fact-checker enforces this. Vetter and owner decisions are never overwritten by later automatic tiering.
