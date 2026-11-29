# IZAKHONO Credit Readiness Engine

An independent, model-agnostic alpha service for assembling evidence-led funding-readiness profiles and transparent financial summaries.

## Scope
- Collects business profile metadata, evidence inventory and explicitly supplied financial inputs.
- Produces missing-evidence lists, evidence/verification coverage, indicative operating cashflow and explainable readiness indicators.
- Does **not** lend, broker credit, determine creditworthiness, calculate approval probability, or replace a lender's affordability and credit assessment.
- Does not ingest bureau data or use protected-class, demographic, behavioural or inferred personal data.

## API
- `GET /healthz`
- `POST /v1/profiles`
- `POST /v1/profiles/:id/assessment`

Example:
```json
{
  "businessName": "Example Trading",
  "country": "ZA",
  "sector": "Manufacturing",
  "requestedFunding": 500000,
  "fundingPurpose": "Production equipment",
  "financials": {
    "monthlyRevenue": 100000,
    "monthlyOperatingCosts": 65000,
    "monthlyDebtService": 10000,
    "cashAvailable": 25000
  },
  "evidence": [
    {"type":"bank_statements","reference":"BANK-2026-Q3","period":"2026-Q3","verified":false}
  ]
}
```

## Run
Requires Node.js 20+.
```sh
npm test
npm start
```

## Alpha limitations and release gates
- Storage is in-memory only; records disappear on restart. Do not use real customer or personal financial data in this alpha.
- No authentication, authorisation, encryption-at-rest, persistent database, file upload, document parsing, audit trail or production retention controls are included.
- Do not expose publicly or connect to live customer workflows until security, privacy, POPIA, NCA/NCR perimeter, access control, persistence, audit, backup/restore and professional review gates are completed.
- All amounts are supplied by the user and must be reconciled to source documents.
- Readiness score is a completeness/verification aid only; never market it as a lender score or approval probability.