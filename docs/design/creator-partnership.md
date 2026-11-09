# Design log: Creator Partnership

Status: confirmed by the user (2026-11-10). Source idea: `docs/sources/user-framework.md` U7.
ADRs: 0006 (YMYL banned), 0007 (Partnership on Whop). Milestones: PLAN.md M9–M10.

## Idea in one paragraph
Distribution through micro-creators. For each finished Product, find Partner Creators in the
same industry/keyword (about 50K–200K views per piece of content, 10K–100K followers, no
product of their own, business email in bio), offer a Partnership by email, let the user
accept or decline each interested creator, then publish a Personalized Edition in the
creator's Creator Voice and branding on Whop, sharing revenue (AI proposes 50/50 or 70/30).
Targeting about 0.5% of a creator's audience is enough.

## Decisions
- P1 Order: product first. Flows A–C produce one base Product; Partner Creators are found
  for it; each accepted Partnership yields a Personalized Edition. Research is reused.
- P2 Creator review of the Personalized Edition is optional. The outreach offer states that
  we produce a product under their name, in their style, with a Revenue Share. Reputation
  risk is handled by avoiding risky markets and strict gating against false claims
  (scope of "risky markets" open: Q5).
- P3 Outreach emails are always approved by the user per daily batch before sending.
- P4 Vocabulary: Partner Creator, Partnership, Revenue Share, Creator Voice, Personalized
  Edition (GLOSSARY.md).

- P5 YMYL is banned system-wide (supersedes D16 / ADR 0002's YMYL part; M9 and the
  safety-reviewer path go away). Boundary of "YMYL" still to define (Q9), because the
  user's framework puts pain in Wealth, Health, and Relationship.
- P6 Silence never means consent. Publishing under a creator's name needs their explicit
  yes; how long to wait before a Partnership lapses is open (Q10). (Corrects the earlier
  "silence = consent" suggestion.)
- P7 Creator Voice comes from public content (transcripts of recent videos, channel
  description, avatar/banner colours) plus an optional brand kit from the creator.
- P8 Outreach includes a cheap personalised cover mockup; the full Personalized Edition is
  produced only after the user accepts the Partnership.

- P9 YMYL boundary. Banned: diagnosis/treatment/medication/supplements, pregnancy and
  infant/child health, mental health conditions, diets for medical conditions; investing/
  trading/crypto, debt/loans, tax, insurance, retirement; legal advice. Allowed: career,
  freelancing, business and sales, productivity, communication and relationships, everyday
  habits of healthy adults (sleep, routines, light exercise).
- P10 Publish consent: reminder on day 3, Partnership lapses on day 7 without an explicit yes;
  the Personalized Edition is archived, never published.
- P11 Revenue Share must be dynamic and fitted to each creator (mechanism: Q13).
- P12 "Already sells something" disqualifies a creator: any form of selling, including
  merch and Patreon. Detected from links in channel and video descriptions (the only signal
  the API exposes).

- P13 Revenue Share = negotiable Offer. The Offer is a menu of Commitment Tiers (e.g.
  Mention ≈ 35%, Feature ≈ 50%, Partner ≈ 65% to the creator); a script shifts each tier
  ±10 points from engagement (views/subscribers), topic fit, and upload consistency, inside
  a floor/ceiling the user sets. Creators may counter-offer; an agent evaluates the counter
  against the user's limits and drafts a reply; the user decides.
- P14 Outreach envelope: only to a business email the creator wrote in their own channel
  description or bio; creators outside the UK/EU only; max 20 emails/day; each email
  personal; sender identity, postal address, and a stop-contacting option in every email;
  permanent do-not-contact list; at most one follow-up. Residual YouTube-ToS risk accepted
  by the user.
- P15 Discovery: YouTube automatic (search by the Product's industry + keywords). Instagram
  manual: the user supplies usernames filtered by hand for an approved Topic; the system
  reads them via Instagram Business Discovery (exact username; Business/Creator accounts
  only; needs the user's IG professional account + Facebook Page + own Meta app). Email
  only if written in the bio, otherwise the system drafts a DM the user sends by hand.
  Spike required: does a development-mode app with the user's own token suffice?
- P16 CAN-SPAM postal address: the user's Indonesian address.
- P17 Two flows. Flow P1 Creator Outreach (per Product, daily): discovery → filters and fit
  score → personalised drafts + cover mockup → daily batch gate → send → one follow-up.
  Flow P2 Partnership (per creator who replies with interest): negotiation → user decision
  gate → Creator Voice → Personalized Edition → publish consent (day 3 reminder, day 7
  lapse) → publish on Whop with automatic revenue share and Partner Kit. Flow D (Launch Kit)
  folds into P2's publish stage.
- P18 Outreach is sent from, and replies read in, a new Gmail account used only for
  outreach (Gmail API), so the user's main account reputation is not at risk.
- P19 Personalized Edition: tone, wording, examples, greeting, opening in the creator's
  voice, colours and cover may change. Every claim and its sources stay locked; a script
  compares the edition's claims with the base Product. No personal stories of the creator
  unless they come from their public content or brand kit.
- P20 Partner Kit (guidance + mandatory disclosure text) for every Partnership, and a
  monitor that reads the creator's YouTube promo videos (description + transcript) and
  alerts the user to a missing disclosure or exaggerated claims. Instagram: a checklist
  the user reviews by hand. Purpose: protect the user's Whop account and reputation.
- P21 A Partnership runs open-ended; either side may end it with 30 days' notice.
- P22 When a Partnership ends, its Personalized Edition stops selling; existing buyers keep
  access; the base Product stays the user's and can be paired with another creator.
- P23 The user has a Whop seller account, KYC done, bank account linked. Indonesia is on
  Whop's supported payout list (KYC, $10 minimum). Payouts do not exist in Whop's sandbox,
  so M10 proves products, checkout, revenue share, and refunds in the sandbox; a real payout
  is first observed on the first real sale.
- P27 Instagram is automated in v1 through the user's own Meta developer app (Business
  Discovery). The user sets up the IG professional account, Facebook Page, and app; an M9
  spike proves development mode is enough before building on it.
- P28 Revenue share mechanics: each Personalized Edition is its own Whop product with the
  creator's rev_share override, so every sale of it is split after Whop fees into the
  creator's Whop balance; refunds claw back.
- P29 (2026-11-10, refines P27) Meta blocks Page/app creation from the user's devices for
  now, and Composio's Instagram connection uses Instagram Login, where `business_discovery`
  does not exist (tested: "Tried accessing nonexisting field"; its token is rejected on
  graph.facebook.com). So Instagram in v1 is manual: the user enters followers, views of a
  few posts, and the bio email when adding a creator; after a Partnership starts, the
  creator supplies post links, captions, and a brand kit for the Creator Voice. The Meta app
  (`npm run spike:instagram`) is added later if the hold lifts.
- P30 (2026-11-10, supersedes P29's "scraping stays out") Instagram data comes from Apify
  (apify/instagram-profile-scraper with the about add-on for country, and
  apify/instagram-reel-scraper, 10 reels, no paid transcript/video add-ons): bio,
  followers, external URL, email, country, reels with views and captions, video URLs. We
  download a few videos ourselves and transcribe them locally (Whisper) for the Creator
  Voice. Cost about $0.04 per creator; the free plan ($5/month, no card) covers ~125
  creators a month. The user accepted that this breaks Instagram's terms (Apify carries the
  account risk, not the user). Only creators the user picked are fetched. The public
  privacy page says data may come from third-party data providers.
  Spike 2026-11-10 (`npm run spike:instagram-apify -- natgeo --download`): PASS in 20 s for
  ~$0.03 (1 profile + 10 reels). Returned bio, followers, external URL, business category,
  reels with videoPlayCount/videoViewCount, likes, captions, videoUrl and audioUrl (audio is
  enough for Whisper), paidPartnership flag. The "about" add-on returned no country and
  was not charged, so Instagram region (UK/EU filter) needs another signal or the user's
  judgement. Our own download of a reel from videoUrl worked (5 MB). Micro creator check
  (@corespear, run by the user): PASS, 23,982 followers, 10 reels, median 21,547 views, no
  bio email; it would fail the 50K–200K views filter, which shows the filter is computable.
- P31 Whop: `/plans` is deprecated since 2026-09-24; use `/variants`. API key permissions
  (from Whop's OpenAPI): access_pass:create/update, plan:create/update,
  experience:create/attach, courses:update, affiliate:create/update/basic:read,
  payment:basic:read, member:basic:read, developer:manage_webhook (optional). Never grant
  payout:* or payment:charge; refunds stay manual (no payment:manage). Sandbox key
  verified 2026-11-10 (200 on sandbox-api, 401 on production). `GET /products` without
  an account filter returns other sellers' public products. The filter is `account_id`
  (biz_..., env WHOP_COMPANY_ID); with it the new sandbox business lists 0 products.
  Reading our own products/variants also needs `access_pass:basic:read` and
  `plan:basic:read`, missing from the first permission list. Creators need a Whop account with KYC to
  withdraw (written into the terms and onboarding). Verified in sandbox in M10.
- P24 A Partnership is formalised by a one-page terms document (Revenue Share and Commitment
  Tier, FTC disclosure duty, 30-day termination, Edition withdrawal at the end) and the
  creator's explicit "I agree" email reply, stored as the consent record.
- P25 Edition price: suggested from competitor prices (Flow A) and the creator's audience,
  approved by the user at the Partnership decision gate, written into the terms.
- P26 Milestones: M9 = Flow P1 Creator Outreach, M10 = Flow P2 Partnership + Publish
  (replaces Flow D), after Flow C (M8). The runner gains a `wait` step kind (email reply,
  day-3/day-7 deadlines) and a daily trigger.

## Proposed agents (same contract + Skills + Playbook + Toolbox pattern)
P1: creator-fit-analyst (topic fit from recent titles/transcripts; Read), outreach-writer
(personal partnership email + DM drafts; Read). P2: reply-analyst (classify replies, judge
counter-offers against the user's limits, draft answers; Read), voice-analyst (Creator
Voice profile from transcripts, captions, channel art; Read), edition-writer (rewrite
Sections in the Creator Voice with claims locked; Read), promo-monitor (disclosure and claim
check on promo videos; Read). launch-copywriter stays for listing and sales copy.
Scripts: YouTube/Instagram discovery and the four filters + "already sells" + region +
public-email checks, Offer calculator, claims-lock diff, Gmail send/read, deadlines, Whop
publish and rev_share override.
Removed by P5: safety-reviewer agent, ymyl-safety skill, M9 YMYL milestone.

## Platform facts (research 2026-11-10; sources in the session report)
- YouTube Data API: keyword channel search (100 search calls/day, 50 results each), channel
  and per-video stats (1 unit each, 10,000/day). Stats fetched without the creator's
  authorisation must be refreshed or deleted after 30 days. The "View email address"
  business email is not in the API and scraping it is prohibited; an email written in the
  channel description is readable. YouTube ToS forbids harvesting personal data for
  unsolicited mass solicitation.
- Instagram: keyword discovery only via the Creator Marketplace API (Advanced Access + app
  review + eligible brand account). TikTok: no commercial discovery API.
- Whop API: create products, upload images, create plans, deliver PDFs via course lessons.
  Automatic transaction-level revenue share via affiliate overrides (`rev_share`, 1–100%);
  the partner needs a Whop account. Fees 2.7% + $0.30 domestic cards (+1.5% international).
  Indonesia is on the supported payout list (KYC, $10 minimum). The sandbox
  (sandbox.whop.com) supports test cards and refunds but not payouts.
- Gmail consumer: ~500 sends/day; policy forbids unsolicited commercial mail; keep spam rate
  < 0.3%.
- Law: CAN-SPAM applies to B2B (postal address, opt-out honoured within 10 business days,
  not deceptive). UK/EU sole traders need prior consent for email marketing; GDPR Art. 14
  notice at first contact. Indonesia UU PDP: lawful basis and notice.
- FTC 16 CFR 255: Partner Creators must disclose the revenue share clearly in each
  promotion; the seller is liable too and should give guidance and monitor.

## Open
Nothing. Questions Q1–Q28 answered; P27–P28 refine P15 and P23.
