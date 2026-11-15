import type { SourceKind, Tier, TierDecision, TierSignals } from "./model.ts";

// Evidence Tier rules (ADR 0002): T1 guideline / systematic review / meta-analysis, T2 RCT,
// T3 observational or other primary research, T4 expert opinion, T5 community content.

// PubMed PublicationType → tier. A record takes the strongest tier among its types.
const PUBMED: Record<string, Tier> = {
  "Practice Guideline": "T1",
  Guideline: "T1",
  "Consensus Development Conference": "T1",
  "Consensus Development Conference, NIH": "T1",
  "Systematic Review": "T1",
  "Meta-Analysis": "T1",
  "Network Meta-Analysis": "T1",
  // Only an explicit randomization tag is T2; PubMed adds it whenever a trial was randomized.
  "Randomized Controlled Trial": "T2",
  "Equivalence Trial": "T3",
  "Pragmatic Clinical Trial": "T3",
  "Clinical Trial, Phase III": "T3",
  "Clinical Trial, Phase IV": "T3",
  "Observational Study": "T3",
  "Clinical Trial": "T3",
  "Controlled Clinical Trial": "T3",
  "Clinical Trial, Phase I": "T3",
  "Clinical Trial, Phase II": "T3",
  "Comparative Study": "T3",
  "Multicenter Study": "T3",
  "Evaluation Study": "T3",
  "Validation Study": "T3",
  "Twin Study": "T3",
  "Clinical Study": "T3",
  "Case Reports": "T4",
  Review: "T4",
  "Scoping Review": "T4",
  Editorial: "T4",
  Comment: "T4",
  Letter: "T4",
  "Clinical Trial Protocol": "T4",
  Lecture: "T4",
  Interview: "T4",
  "Historical Article": "T4",
  News: "T5",
  "Newspaper Article": "T5",
};

// Records that are notices about other records, not evidence.
const PUBMED_EXCLUDE = new Set(["Retraction of Publication", "Published Erratum", "Retracted Publication", "Expression of Concern"]);

const RANK: Record<Tier, number> = { T1: 1, T2: 2, T3: 3, T4: 4, T5: 5 };
const strongest = (tiers: Tier[]) => tiers.reduce<Tier | undefined>((a, t) => (!a || RANK[t] < RANK[a] ? t : a), undefined);

export type Classified = TierDecision & { exclude?: string };

export function tierFromPubmedTypes(types: readonly string[]): Classified | undefined {
  const excluded = types.find((t) => PUBMED_EXCLUDE.has(t));
  const known = types.filter((t) => PUBMED[t]);
  // "Journal Article" sits on nearly every record, reviews included, so it decides only alone.
  if (!known.length && types.includes("Journal Article")) return { tier: "T3", reason: "PubMed publication type: Journal Article (no design type)", by: "pubmed", ...(excluded ? { exclude: `PubMed marks it: ${excluded}` } : {}) };
  const tier = strongest(known.map((t) => PUBMED[t]!));
  if (!tier) return undefined;
  const why = known.filter((t) => PUBMED[t] === tier);
  return { tier, reason: `PubMed publication type: ${why.join(", ")}`, by: "pubmed", ...(excluded ? { exclude: `PubMed marks it: ${excluded}` } : {}) };
}

// Title patterns. Reporting guidelines (PRISMA, CONSORT) ask authors to name the design in the
// title, which is what makes title evidence usable when no curated type exists.
const T1_TITLE = /\b(systematic(?:al)?(?:ally)? review|meta-?analys[ie]s|meta-?analytic|umbrella review|network meta|pooled analysis of (?:randomi[sz]ed|trials)|consensus (?:statement|recommendations?|guidelines?|report)|position (?:statement|paper|stand))/i;
// A guideline itself, not a study about guidelines ("adherence to guideline recommendations").
const GUIDELINE_TITLE = /\b((?:clinical )?practice guidelines?|(?:clinical )?practice (?:recommendations|parameters?)|scientific statement|policy statement|expert consensus|Leitlinie|Appropriateness Criteria|guidelines? (?:for|on)\b|guideline:|guidelines?$|recommendations? (?:for|on|from) (?:the )?(?:management|treatment|diagnosis|prevention|screening|use)\b)/i;
const ABOUT_GUIDELINE = /\b(adherence|compliance|implementation|awareness|knowledge|uptake|concordance|attitudes?|barriers?|evaluation|appraisal|quality)\b[^:]*\bguidelines?/i;
const PROTOCOL_TITLE = /\b(protocol|study design and rationale|design and methods? of)\b/i;
const T2_TITLE = /\b(randomi[sz]ed|randomly assigned|RCT\b|cluster[- ]randomi[sz]ed|placebo[- ]controlled)/i;
const CASE_TITLE = /\b(case report|a case of|case series|report of (?:a|two|three) cases?)\b/i;
// Abstract sentences that reporting guidelines (CONSORT, PRISMA, CARE) make authors write.
const T1_ABSTRACT = /\b(PRISMA|(?:this|we (?:conducted|performed|undertook)(?: an?)?) (?:systematic(?:ally)? review|meta-analy)|systematic(?:ally)? (?:searched|search of) (?:\w+ ){0,3}(?:databases|PubMed|MEDLINE|Embase)|pooled (?:analysis|estimates?|prevalence|odds|risk)|random[- ]effects? (?:model|meta))/i;
const GUIDELINE_ABSTRACT = /\b(this guideline|these guidelines|the guideline (?:panel|development)|recommendations were (?:developed|formulated|made|graded)|Appropriateness Criteria|guideline development group|consensus (?:was reached|panel))/i;
const PROTOCOL_ABSTRACT = /\b(will be (?:randomi[sz]ed|recruited|enrolled|allocated|assigned|included)|this protocol|study protocol|trial registration[^.]{0,80}(?:prospectively|ongoing))/i;
const T2_ABSTRACT = /\b((?:were|was|being) (?:randomi[sz]ed|randomly (?:assigned|allocated))|randomly (?:assigned|allocated) (?:to|into)|(?:a|an|this|our) (?:\w+[- ]){0,3}randomi[sz]ed (?:\w+[- ]){0,3}(?:trial|study))/i;
const CASE_ABSTRACT = /\b((?:we|here(?:in)?,? we|this report) (?:present|report|describe|discuss)(?:ed)? (?:a|an|the|two|three|four|our) (?:\w+ ){0,4}(?:case|cases|patient|man|woman|boy|girl|infant)|\d{1,3}-(?:year|month|week|day)-old (?:\w+ )?(?:man|woman|male|female|boy|girl|patient|infant|child|neonate|gentleman|lady)|case (?:presentation|description|summary)\s*:?)/i;
const REVIEW_TITLE = /\b(review|overview|narrative|perspective|commentary|viewpoint|editorial|state of the art|update on|primer)\b/i;

export type ClassifyInput = { kind: SourceKind; title: string; abstract?: string | undefined; signals: TierSignals };

// The tier a Source gets before any person or vetter agent looks at it.
export function classifyTier(c: ClassifyInput): Classified {
  const s = c.signals;
  const retracted = s.retracted ? { exclude: "retracted" } : {};
  switch (c.kind) {
    case "community_post":
      return { tier: "T5", reason: "community content", by: "rule" };
    case "screenshot":
      return { tier: "T5", reason: "owner screenshot of a marketplace listing: seller-controlled, partial signals", by: "rule" };
    case "video":
    case "web_page":
      return { tier: "T5", reason: "not vetted yet; a vetter may raise an identified expert or official body", by: "rule" };
    case "guideline":
      return { tier: "T1", reason: "official guideline", by: "rule" };
    case "book":
      return { tier: "T4", reason: "book: expert opinion", by: "rule" };
    case "pdf_upload":
      return { tier: "T4", reason: "uploaded document; a vetter sets its tier after reading it", by: "rule" };
    case "dataset":
      return { tier: "T3", reason: "measured data from the publisher", by: "rule" };
    case "paper":
      break;
  }

  if (s.pubmed_types?.length) {
    const p = tierFromPubmedTypes(s.pubmed_types);
    if (p) return { ...p, ...(p.exclude ? {} : retracted) };
  }

  const s2 = new Set(s.s2_types ?? []);
  const oa = s.openalex_type;
  const title = c.title;
  const abstract = c.abstract ?? "";
  const protocol = PROTOCOL_TITLE.test(title) || PROTOCOL_ABSTRACT.test(abstract) || s2.has("ClinicalTrialProtocol");
  const decide = (tier: Tier, reason: string): Classified => ({ tier, reason, by: "heuristic", ...retracted });

  if (oa === "retraction" || oa === "erratum" || s.crossref_type === "retraction") return { ...decide("T5", `notice, not evidence (${oa ?? s.crossref_type})`), exclude: "a notice about another record" };
  if (s2.has("MetaAnalysis")) return decide("T1", "Semantic Scholar type: MetaAnalysis");
  if (!protocol && T1_TITLE.test(title)) return decide("T1", "title names a systematic review, meta-analysis, or consensus statement");
  if (GUIDELINE_TITLE.test(title) && !ABOUT_GUIDELINE.test(title)) return decide("T1", "title names a guideline");
  if (!protocol && T1_ABSTRACT.test(abstract)) return decide("T1", "abstract describes a systematic review or meta-analysis");
  if (GUIDELINE_ABSTRACT.test(`${title} ${abstract}`)) return decide("T1", "abstract describes a guideline");
  if (oa === "standard") return decide("T1", "OpenAlex type: standard");
  if (protocol) return decide("T4", "study protocol: no results yet");
  if (T2_TITLE.test(title)) return decide("T2", "title names a randomized trial");
  if (s2.has("CaseReport") || CASE_TITLE.test(title) || CASE_ABSTRACT.test(abstract)) return decide("T4", "case report");
  if (T2_ABSTRACT.test(abstract)) return decide("T2", "abstract describes randomized allocation");
  if (oa === "editorial" || oa === "letter" || oa === "peer-review" || s2.has("Editorial") || s2.has("LettersAndComments")) return decide("T4", `editorial, letter, or comment`);
  if (oa === "review" || s2.has("Review")) return decide("T4", "narrative review: expert synthesis without a systematic method");
  if (oa === "book" || oa === "book-chapter" || oa === "reference-entry" || s2.has("Book")) return decide("T4", "book or chapter: expert opinion");
  if (s2.has("News") || oa === "paratext" || oa === "other") return decide("T5", `not a research article (${oa ?? "news"})`);
  if (!oa && !s2.size && REVIEW_TITLE.test(title)) return decide("T4", "title names a review or opinion piece");
  if (s2.has("ClinicalTrial")) return decide("T3", "clinical trial without randomization in the title");
  return decide("T3", `primary research article${oa ? ` (OpenAlex type: ${oa})` : ""}`);
}
