import test from "node:test";
import assert from "node:assert/strict";
import { createProfile, assessReadiness, requiredEvidence } from "../src/engine.mjs";

test("requires a business name", () => {
  assert.throws(() => createProfile({}), /businessName/);
});

test("returns missing evidence and does not claim approval", () => {
  const profile = createProfile({ businessName: "Example Trading" });
  const result = assessReadiness(profile);
  assert.equal(result.readinessScore, 0);
  assert.deepEqual(result.missingEvidence, requiredEvidence());
  assert.match(result.purpose, /not a credit decision/);
});

test("calculates transparent indicative cashflow", () => {
  const profile = createProfile({
    businessName: "Example Trading",
    financials: { monthlyRevenue: 100000, monthlyOperatingCosts: 65000, monthlyDebtService: 10000, cashAvailable: 25000 },
    evidence: requiredEvidence().map(type => ({ type, verified: true, reference: "DOC-001" }))
  });
  const result = assessReadiness(profile);
  assert.equal(result.cashflow.indicativeMonthlyOperatingCash, 35000);
  assert.equal(result.cashflow.indicativeMonthlyCashAfterDebtService, 25000);
  assert.equal(result.cashflow.indicativeDebtServiceCoverage, 3.5);
  assert.equal(result.readinessTier, "well-documented");
});

test("flags negative cash remaining after debt service", () => {
  const profile = createProfile({
    businessName: "Example Trading",
    financials: { monthlyRevenue: 50000, monthlyOperatingCosts: 42000, monthlyDebtService: 12000, cashAvailable: 0 }
  });
  const result = assessReadiness(profile);
  assert.ok(result.indicators.some(x => x.includes("negative")));
});