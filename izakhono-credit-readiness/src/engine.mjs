const REQUIRED_EVIDENCE = [
  "company_registration", "bank_statements", "financial_statements",
  "management_accounts", "tax_status", "ownership_and_management",
  "funding_purpose", "cashflow_forecast"
];

const ALLOWED_EVIDENCE = new Set([
  ...REQUIRED_EVIDENCE, "invoices", "customer_contracts", "supplier_quotes",
  "asset_register", "debt_schedule", "payroll_summary", "proof_of_address",
  "business_plan", "other"
]);

const asText = (v, max = 240) => typeof v === "string" ? v.trim().slice(0, max) : "";
const asMoney = v => Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : null;

export function createProfile(input = {}) {
  const businessName = asText(input.businessName, 160);
  if (!businessName) throw new Error("businessName is required");
  const evidence = Array.isArray(input.evidence) ? input.evidence : [];
  return {
    profileVersion: 1,
    businessName,
    country: asText(input.country || "ZA", 2).toUpperCase(),
    sector: asText(input.sector, 100),
    legalForm: asText(input.legalForm, 80),
    tradingSince: asText(input.tradingSince, 20),
    requestedFunding: asMoney(input.requestedFunding),
    fundingPurpose: asText(input.fundingPurpose, 500),
    financials: {
      monthlyRevenue: asMoney(input.financials?.monthlyRevenue),
      monthlyOperatingCosts: asMoney(input.financials?.monthlyOperatingCosts),
      monthlyDebtService: asMoney(input.financials?.monthlyDebtService),
      cashAvailable: asMoney(input.financials?.cashAvailable)
    },
    evidence: evidence.filter(e => e && ALLOWED_EVIDENCE.has(e.type)).map(e => ({
      type: e.type,
      reference: asText(e.reference, 120),
      period: asText(e.period, 40),
      verified: e.verified === true,
      notes: asText(e.notes, 240)
    }))
  };
}

export function assessReadiness(profile) {
  if (!profile || profile.profileVersion !== 1) throw new Error("Unsupported profile");
  const present = new Set(profile.evidence.map(e => e.type));
  const gaps = REQUIRED_EVIDENCE.filter(type => !present.has(type));
  const unverified = profile.evidence.filter(e => !e.verified).map(e => e.type);
  const f = profile.financials;
  const completeFinancials = [f.monthlyRevenue, f.monthlyOperatingCosts, f.monthlyDebtService, f.cashAvailable].every(v => v !== null);
  const netOperatingCash = completeFinancials ? f.monthlyRevenue - f.monthlyOperatingCosts : null;
  const postDebtCash = completeFinancials ? netOperatingCash - f.monthlyDebtService : null;
  const debtServiceCoverage = completeFinancials && f.monthlyDebtService > 0
    ? Number((netOperatingCash / f.monthlyDebtService).toFixed(2)) : null;

  const evidenceCoverage = Math.round(((REQUIRED_EVIDENCE.length - gaps.length) / REQUIRED_EVIDENCE.length) * 100);
  const verificationCoverage = profile.evidence.length
    ? Math.round((profile.evidence.filter(e => e.verified).length / profile.evidence.length) * 100) : 0;
  const financialCompleteness = completeFinancials ? 100 : 0;
  const score = Math.round(evidenceCoverage * 0.55 + verificationCoverage * 0.25 + financialCompleteness * 0.20);

  const indicators = [];
  if (!completeFinancials) indicators.push("Financial inputs are incomplete; cash-flow capacity cannot be assessed.");
  if (postDebtCash !== null && postDebtCash < 0) indicators.push("Indicative monthly cash remaining after stated operating costs and debt service is negative.");
  if (debtServiceCoverage !== null && debtServiceCoverage < 1) indicators.push("Stated operating cash flow is below stated monthly debt service.");
  if (unverified.length) indicators.push("Some evidence items are marked unverified and require source-document review.");
  if (gaps.length) indicators.push("Required evidence is missing; the profile is not yet submission-ready.");

  const tier = score >= 85 && gaps.length === 0 && unverified.length === 0
    ? "well-documented" : score >= 60 ? "developing" : "early-stage";
  return {
    assessmentVersion: "1.0.0",
    purpose: "funding-readiness support, not a credit decision or approval prediction",
    readinessScore: score,
    readinessTier: tier,
    evidenceCoveragePercent: evidenceCoverage,
    verificationCoveragePercent: verificationCoverage,
    missingEvidence: gaps,
    unverifiedEvidence: [...new Set(unverified)],
    cashflow: {
      inputsComplete: completeFinancials,
      indicativeMonthlyOperatingCash: netOperatingCash,
      indicativeMonthlyCashAfterDebtService: postDebtCash,
      indicativeDebtServiceCoverage: debtServiceCoverage
    },
    indicators,
    recommendations: [
      ...gaps.map(type => ({ action: "provide_evidence", evidenceType: type })),
      ...unverified.map(type => ({ action: "verify_source_document", evidenceType: type })),
      ...(completeFinancials ? [] : [{ action: "complete_financial_inputs" }]),
      { action: "review_all_figures_against_source_documents" }
    ],
    limitations: [
      "This assessment does not determine creditworthiness, eligibility, affordability under any lender policy, or likelihood of approval.",
      "No bureau, protected-class, demographic, behavioural, or inferred personal data is used.",
      "Figures are user-supplied and remain unverified unless a qualified reviewer verifies the source evidence.",
      "A lender or authorised credit provider must conduct its own lawful assessment."
    ]
  };
}

export const requiredEvidence = () => [...REQUIRED_EVIDENCE];