# FAISReady launch checklist

Last verified review: 5 December 2026.

## Verified assets and deployment evidence
- Public responsive FAISReady site and RE5/RE1 practice experience are present in this repository.
- RE5 and RE1 practice tracks, drills, diagnostics and mock formats are implemented in the static front end.
- Vercel production deployment for the FAISReady project is marked READY; the latest source changes still require publication and browser verification.
- The active WebStart `izakhono-revenue` Edge Function is deployed and supports the configured RE5 R299 and RE5 + RE1 R549 iKhokha redirect offers.
- The RE1 R399 request form now posts to the existing revenue function and stores a consent-based lead in `public.faisready_professional_exam_leads`.
- The lead table has RLS enabled, no public table policies, service-role-only access, a consent record, idempotent source reference and keyed IP hash for rate limiting.
- GitHub source now distinguishes payment-link requests from actual completed payments.

## Payment controls and remaining verification
1. RE5 R299 and RE5 + RE1 R549 iKhokha links are configured. Complete an authorised end-to-end payment test and reconcile the merchant-side result before claiming checkout is fully verified.
2. RE1 R399 remains a request-and-follow-up flow. No exact direct RE1 iKhokha URL has been independently verified; do not invent or publish one.
3. The RE1 request form records a lead only. It does not charge the learner or grant paid access.
4. Verify browser submission from `faisready.co.za` and the GitHub Pages origin, then confirm the lead appears in the protected table.
5. Verify payment callbacks, amount, currency, merchant identity and final provider status before granting 90-day or 120-day entitlements.
6. PayFast is a legacy fallback in older code and documentation, not the current default launch gateway.
7. The optional Python iKhokha runtime adapter expects the IZAKHONO PAY API and its protected environment variables; it is not the public redirect route and is not verified as a live payment service.

## Platform features not currently verified as live
The original FAISReady Supabase project is inactive. The following foundations may exist in source or historical migrations, but must not be described as live until reactivated or migrated to an active backend and tested:
- Learner authentication and learner profiles
- Employer workspace creation and tenant membership
- Jobs publishing and open-role listings
- Workforce Intelligence
- Call-centre CRM, QA and remediation workflows
- Paid entitlements, renewal handling and payment reconciliation

## Content governance
- Use original preparation questions only; make no leaked-paper or recalled-question claims.
- Maintain mapping to current FSCA RE1/RE5 preparation guidance and applicable legislation.
- Obtain qualified FAIS compliance/training review before claiming complete regulatory-content coverage.
- Keep official RE status separate from internal FAISReady readiness scores.

## Commercial launch language
- Safe: public practice experience, exam-preparation content, payment-link request capture, and configured iKhokha routes for specified offers.
- Do not claim: FSCA-approved/accredited, guaranteed pass, fully verified live paid checkout, fully operational learner LMS, or live telephony until those facts are independently tested.
