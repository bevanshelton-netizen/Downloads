# KORA LIVE — Global Artist, Promoter and Concert Marketplace

## Commercial model

KORA LIVE has two complementary partner routes.

### Standard marketplace
Artists, promoters, festivals, venues and authorised management create a dedicated KORA partner page. KORA provides discovery, event listings, approved promotion, social distribution, referral attribution and authorised commerce integrations.

Default commercial proposal: 10% KORA commission and 90% partner share on commissionable net receipts from qualifying transactions processed through or demonstrably attributed to KORA. The commission base excludes separately itemised taxes, refunds/chargebacks and agreed payment-processing costs. The contract must define the attribution window, product categories, currency conversion source, reporting, refund adjustments, settlement cycle and audit rights. This is a proposed standard, not a signed agreement or a claim on unrelated worldwide earnings.

### Exclusive event partnership
KORA may negotiate exclusivity for a specifically defined event or commercial scope. Every agreement must identify the counterparty's authority, event, territory, channels, duration, inventory, ticketing rights, marketing rights, permitted sublicensing, commission, sponsor conflicts, cancellation/refund handling, settlement, liability and termination. Exclusivity is not effective until an authorised agreement is signed and verified.

Ticket sales, event promotion, artist representation, music recording, performance, live broadcast, on-demand streaming and clip rights are distinct grants. A ticket-sales or promotion agreement does not grant broadcast rights. Broadcast distribution must fail closed until the relevant rights are documented for each territory, platform, language and window.

## Partner page proposition
Each approved partner page can contain verified identity and biography, approved event and tour listings, authorised ticket offers and external checkout links, merchandise/VIP/fan experiences where seller and fulfilment are verified, approved videos/interviews/photographs/social links, and partner sales reporting.

## Social marketing system
- One campaign per event and objective; platform-specific post drafts.
- Human approval before publication.
- Publish through official, authorised KORA accounts only.
- Start with organic distribution. Paid spend requires a funded, approved budget.
- Use tracked short links; activate attribution only after the post is publicly published and its event remains published.
- Track clicks and attributable completed transactions where the ticketing provider supplies reliable conversion data.
- Never claim an account is connected or a post is live until verified.
- API credentials must be stored in IZAKHONO VAULT, not application tables or source code.

## Launch acquisition plan
Prioritise a pilot cohort of 20–30 independent artists, concert promoters, regional festivals, music venues, artist management/booking agencies and authorised primary ticketing partners. Offer a free-to-start profile, approved event page, coordinated organic social campaign and 10% commission on qualifying KORA-attributed transactions. Offer exclusive terms only where the promoter can grant them and the scope is precisely negotiated.

### 30-day launch sequence
- Days 1–5: verify KORA social accounts, complete partner terms, prepare brand assets and a one-page partner deck.
- Days 6–10: recruit first artists/promoters; verify identities, event facts, inventory and seller-of-record.
- Days 11–15: publish first partner profiles and event pages; obtain written creative and promotional approvals.
- Days 16–20: prepare platform-specific posts, approve copy, publish organically and verify tracked links.
- Days 21–25: review click-throughs, ticket referral conversions, support issues and partner feedback.
- Days 26–30: reconcile commissions, publish a transparent pilot report and improve the partner offer.

## Outreach message
**Subject: Bring your concerts and fans to KORA LIVE**

Hello [Name],

KORA LIVE is building an international concert and event marketplace connecting artists, promoters, festivals and venues with audiences through dedicated partner pages, event discovery, social promotion and authorised ticket-sales routes.

We would like to invite [Artist/Company] to become a founding KORA LIVE partner. The proposed standard model is free to start, with KORA earning a 10% commission on qualifying net revenue generated through the platform. You retain 90% of the commissionable amount, with taxes, refunds and agreed processing costs treated transparently in the contract.

We can discuss dedicated artist/promoter pages, event promotion, social campaigns, authorised ticket offers and—where separately licensed—broadcast opportunities. Exclusive event partnerships can be negotiated separately when the rights and scope are available.

Would you be open to a short introductory discussion?

KORA LIVE Partnerships
[Verified KORA contact details]

## Launch social copy
### General announcement
The world takes the stage. KORA LIVE is bringing artists, concerts, festivals and fans together through one global destination. Discover events, follow the artists and find authorised ticket routes. Artists, promoters and venues: apply to become a founding KORA LIVE partner.

### Artist recruitment
Artists: your next audience could be anywhere. Get a dedicated KORA LIVE profile, showcase approved events and reach fans through coordinated KORA promotion. Join the founding partner programme.

### Promoter recruitment
Promoters and festivals: bring your events to KORA LIVE. List verified events, reach audiences through our social distribution network and discuss authorised ticket partnerships. Start with a free-to-start, performance-aligned commercial proposal.

### Event campaign template
[EVENT NAME] is coming to [CITY] on [DATE]. Explore verified event information and authorised ticket options on KORA LIVE: [TRACKED EVENT LINK]. Follow KORA for updates. Availability and ticket terms are confirmed on the event page.

## Non-negotiable launch controls
- No invented artist endorsement, ticket allocation, discount, event availability, sponsor or audience-reach claims.
- No resale or inventory without written authorisation.
- No ticket funds held or tickets issued until the payment, ticketing, consumer-protection and seller-of-record model is approved.
- No broadcast without separate documented rights.
- No paid advertising without an approved budget.
- No external partner outreach sent until contact details and recipient authority are verified.
- No 10% commission charged on unrelated revenue outside the signed attribution and scope terms.

## Implementation and verification status

The current development branch includes schema 29 for partner verification audit. On publication, the database records the partner page, selected signed agreement, identity and representation-authority evidence references, administrator identity, review attestation and timestamp. Audit entries reject update and delete operations.

The workflow requires an administrator to attest that the referenced records were inspected in the approved private evidence store. This is an accountable review record, not independent cryptographic or legal authentication of the underlying documents. Evidence storage, retention, access controls and document authenticity checks must be confirmed before live partner onboarding.

Schema 29 is committed to the draft development branch only. It has not been applied to a production database. This launch plan and the outreach/social copy above are drafts; no partner outreach or social publication is authorised by their presence in this document.

## Ticket payment and settlement integration

Schema 30 adds a direct iKhokha ticket checkout path. When iKhokha credentials are configured, live KORA ticket checkout selects iKhokha first and requires both the general KORA ticket-live approval and a separate iKhokha-ticket approval flag. The signed callback is matched to the order and payment-link reference; successful callbacks trigger a server-side iKhokha status lookup and amount check before the database issues tickets, records cleared revenue and creates the existing event-hold settlement snapshot.

The iKhokha ticket completion RPC is provider-scoped and idempotent. PayFast remains an existing fallback, and IZAKHONO PAY can continue to orchestrate the PayFast contract. Staff sandbox mode does not initiate a direct live iKhokha link. No live ticket payments, public ticket sales, settlement releases or production migrations are enabled by this code change.

## Net ticket settlement control

Schema 31 corrects the ticket settlement timing: payment completion records the gross provider receipt and creates a held settlement, but does not calculate or release an artist share from gross. An administrator must reconcile taxes, confirmed refunds, chargebacks and provider processing costs against a private provider-statement reference, attest that the evidence was inspected, and submit the figures through the controlled RPC. The database then calculates the artist share and KORA share from the remaining net amount, records an immutable reconciliation audit row, and prevents the financial values from being changed.

The existing event/refund hold still applies after reconciliation. The release RPC is blocked until reconciliation is complete. Historical pending settlements are also blocked from release until they are reconciled; already-released historical rows are not retroactively altered. This is an accountable evidence-review workflow, not independent verification of the source statement. No settlement release has been performed.

## Social-to-ticket attribution

Schema 32 carries the validated social-post tracking code from the referral redirect into the ticket page URL, then into the ticket order only when the referenced post is published, its campaign is active and the campaign event matches the selected ticket event. No tracking cookie is set. When the provider-verified ticket order transitions to complete, a database trigger increments the corresponding social post's conversion count once per order. Invalid, inactive or mismatched referral codes are not attributed.
