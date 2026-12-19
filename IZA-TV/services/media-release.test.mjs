import test from "node:test";
import assert from "node:assert/strict";
import { assertMediaReleaseEvidence } from "./media-release.mjs";

const sourceSha256 = "a".repeat(64);
const now = new Date("2026-12-19T05:00:00.000Z");
const valid = {
  sourceSha256,
  securityScanStatus: "clean",
  securityScanEvidence: {
    verdict: "clean", sourceSha256, scanner: "IZAKHONO Malware Scanner",
    scannerVersion: "1.0.0", scannedAt: "2026-12-19T04:55:00.000Z"
  },
  qcStatus: "passed",
  qcEvidence: {
    verdict: "passed", sourceSha256, tool: "FFprobe/FFmpeg QC",
    toolVersion: "7.1", checkedAt: "2026-12-19T04:57:00.000Z"
  },
  editorialStatus: "approved",
  editorialEvidence: {
    decision: "approved", reviewerId: "editor-123",
    reviewedAt: "2026-12-19T04:59:00.000Z",
    evidenceReference: "review-case-123"
  },
  now
};

test("accepts matching malware, technical QC and editorial evidence", () => {
  assert.equal(assertMediaReleaseEvidence(valid), true);
});

test("rejects absent or non-clean malware scan evidence", () => {
  assert.throws(() => assertMediaReleaseEvidence({ ...valid, securityScanStatus: "pending" }), /SECURITY_SCAN_EVIDENCE_REQUIRED/);
  assert.throws(() => assertMediaReleaseEvidence({
    ...valid, securityScanEvidence: { ...valid.securityScanEvidence, verdict: "infected" }
  }), /SECURITY_SCAN_EVIDENCE_REQUIRED/);
});

test("rejects scan and QC evidence for a different source hash", () => {
  assert.throws(() => assertMediaReleaseEvidence({
    ...valid, securityScanEvidence: { ...valid.securityScanEvidence, sourceSha256: "b".repeat(64) }
  }), /SECURITY_SCAN_EVIDENCE_REQUIRED/);
  assert.throws(() => assertMediaReleaseEvidence({
    ...valid, qcEvidence: { ...valid.qcEvidence, sourceSha256: "b".repeat(64) }
  }), /TECHNICAL_QC_EVIDENCE_REQUIRED/);
});

test("rejects missing technical QC evidence", () => {
  assert.throws(() => assertMediaReleaseEvidence({ ...valid, qcEvidence: {} }), /TECHNICAL_QC_EVIDENCE_REQUIRED/);
});

test("rejects editorial approval without a reviewer and evidence", () => {
  assert.throws(() => assertMediaReleaseEvidence({
    ...valid, editorialEvidence: { ...valid.editorialEvidence, reviewerId: "" }
  }), /EDITORIAL_APPROVAL_EVIDENCE_REQUIRED/);
  assert.throws(() => assertMediaReleaseEvidence({
    ...valid, editorialStatus: "review"
  }), /EDITORIAL_APPROVAL_EVIDENCE_REQUIRED/);
});

test("rejects future-dated or malformed evidence timestamps", () => {
  assert.throws(() => assertMediaReleaseEvidence({
    ...valid, qcEvidence: { ...valid.qcEvidence, checkedAt: "not-a-date" }
  }), /TECHNICAL_QC_EVIDENCE_REQUIRED/);
  assert.throws(() => assertMediaReleaseEvidence({
    ...valid, securityScanEvidence: { ...valid.securityScanEvidence, scannedAt: "2026-12-20T00:00:00.000Z" }
  }), /SECURITY_SCAN_EVIDENCE_REQUIRED/);
});

test("rejects invalid source digest", () => {
  assert.throws(() => assertMediaReleaseEvidence({ ...valid, sourceSha256: "invalid" }), /SOURCE_HASH_INVALID/);
});
