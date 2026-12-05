# FAISReady — deployment handoff

FAISReady is the South African RE5/RE1 regulatory-exam preparation platform. This handoff separates verified public functionality from unfinished learner-platform and payment dependencies.

## Commercial model
- RE5 Complete Prep — R299 / 90 days
- RE1 Complete Prep — R399 / 90 days
- RE5 + RE1 — R549 / 120 days
- Company licensing — R149 (10–49), R119 (50–199), from R89 (200+)

## Verified public experience
- Responsive financial-services public site.
- RE5 and RE1 practice tracks, drills, diagnostics and mock formats.
- RE5 R299 and RE5 + RE1 R549 buttons route through the active WebStart `izakhono-revenue` Edge Function to configured iKhokha destinations.
- RE1 R399 now uses a consent-based request form. The form writes to the protected `faisready_professional_exam_leads` table and returns a reference. No payment is taken by this form.
- The RE1 direct iKhokha payment URL remains unverified and must not be fabricated.
- The public Vercel project has a READY deployment, but publication and browser testing of the latest GitHub changes remain outstanding.

## Payment architecture
- Public direct checkout offers: existing `izakhono-revenue` Edge Function, configured for RE5 and the RE5 + RE1 bundle.
- RE1 request capture: POST to the same function, with origin checks, project API-key header, consent validation, honeypot, keyed IP rate limit and service-role-only database insert.
- Lead data: `public.faisready_professional_exam_leads`; RLS enabled, no anon/authenticated table policies.
- Paid access must only be activated after verified provider callback or independently reconciled payment status.
- PayFast code is legacy and is not the current default.
- `revenue_server_ikhokha.py` is an optional adapter to the IZAKHONO PAY API. Its required protected environment variables are not configured, and it is not the current public checkout path.

## Remaining deployment gates
1. Publish the updated FAISReady static site and verify the RE1 form in a real browser on the official and fallback origins.
2. Confirm that a submitted RE1 request appears in the protected lead table and that the selected contact channel is retained.
3. Verify RE5 and bundle iKhokha destinations with authorised test transactions and provider-side reconciliation.
4. Obtain and verify the exact RE1 R399 iKhokha payment URL before enabling direct RE1 checkout.
5. Implement and test paid-entitlement activation, expiry and refund handling.
6. Reactivate or replace the inactive FAISReady backend before claiming learner login, employer workspaces, job publishing or workforce features are live.
7. Deploy any persistent Python runtime only to an approved execution host with protected secrets.

## Regulatory content policy
FAISReady does not claim to contain leaked or confidential exam papers. The question bank is original preparation content and should be maintained against current FSCA RE1/RE5 guidance, tasks, qualifying criteria and underlying legislation.
