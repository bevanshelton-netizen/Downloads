const SHA256 = /^[a-f0-9]{64}$/;
const ISO_UTC = /^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d{1,3})?Z$/;

function validEvidenceTime(value, now) {
  if (typeof value !== "string" || !ISO_UTC.test(value)) return false;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) && parsed <= now.getTime() + 5 * 60 * 1000;
}

function object(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function assertMediaReleaseEvidence({
  sourceSha256, securityScanStatus, securityScanEvidence,
  qcStatus, qcEvidence, editorialStatus, editorialEvidence, now = new Date()
} = {}) {
  if (!SHA256.test(sourceSha256 || "")) throw new Error("MEDIA_RELEASE_SOURCE_HASH_INVALID");
  if (securityScanStatus !== "clean" || !object(securityScanEvidence) ||
      securityScanEvidence.verdict !== "clean" ||
      securityScanEvidence.sourceSha256 !== sourceSha256 ||
      typeof securityScanEvidence.scanner !== "string" || !securityScanEvidence.scanner.trim() ||
      typeof securityScanEvidence.scannerVersion !== "string" || !securityScanEvidence.scannerVersion.trim() ||
      !validEvidenceTime(securityScanEvidence.scannedAt, now)) {
    throw new Error("MEDIA_RELEASE_SECURITY_SCAN_EVIDENCE_REQUIRED");
  }
  if (qcStatus !== "passed" || !object(qcEvidence) ||
      qcEvidence.verdict !== "passed" || qcEvidence.sourceSha256 !== sourceSha256 ||
      typeof qcEvidence.tool !== "string" || !qcEvidence.tool.trim() ||
      typeof qcEvidence.toolVersion !== "string" || !qcEvidence.toolVersion.trim() ||
      !validEvidenceTime(qcEvidence.checkedAt, now)) {
    throw new Error("MEDIA_RELEASE_TECHNICAL_QC_EVIDENCE_REQUIRED");
  }
  if (editorialStatus !== "approved" || !object(editorialEvidence) ||
      editorialEvidence.decision !== "approved" ||
      typeof editorialEvidence.reviewerId !== "string" || !editorialEvidence.reviewerId.trim() ||
      !validEvidenceTime(editorialEvidence.reviewedAt, now) ||
      (editorialEvidence.evidenceReference !== undefined &&
       (typeof editorialEvidence.evidenceReference !== "string" || editorialEvidence.evidenceReference.length > 512))) {
    throw new Error("MEDIA_RELEASE_EDITORIAL_APPROVAL_EVIDENCE_REQUIRED");
  }
  return true;
}
