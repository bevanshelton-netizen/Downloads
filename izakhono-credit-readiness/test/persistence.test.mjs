import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { createPersistentStore } from "../src/persistent-store.mjs";

test("persists encrypted profiles and enforces per-user ownership", () => {
  const dir = mkdtempSync(join(tmpdir(), "credit-readiness-"));
  const dbPath = join(dir, "data.sqlite");
  const key = randomBytes(32).toString("base64");
  const marker = "SensitiveFactoryName-DO-NOT-STORE-PLAINTEXT";
  const store = createPersistentStore(dbPath, key);
  try {
    const created = store.create("user-a", {
      businessName: marker,
      financials: { monthlyRevenue: 100000, monthlyOperatingCosts: 65000 }
    });
    assert.equal(created.profile.businessName, marker);
    assert.equal(store.get("user-a", created.id).profile.businessName, marker);
    assert.equal(store.get("user-b", created.id), null);
    assert.equal(store.verifyAuditChain(), true);
    const raw = readFileSync(dbPath);
    assert.equal(raw.includes(Buffer.from(marker)), false);
  } finally {
    store.close();
  }
  const reopened = createPersistentStore(dbPath, key);
  try {
    assert.equal(reopened.verifyAuditChain(), true);
  } finally {
    reopened.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("detects audit-chain tampering", () => {
  const dir = mkdtempSync(join(tmpdir(), "credit-readiness-audit-"));
  const dbPath = join(dir, "data.sqlite");
  const key = randomBytes(32).toString("base64");
  const store = createPersistentStore(dbPath, key);
  store.create("user-a", { businessName: "Example" });
  store.close();
  const db = new DatabaseSync(dbPath);
  try {
    db.prepare("UPDATE audit_events SET event_hash=? WHERE id=1").run("f".repeat(64));
  } finally {
    db.close();
  }
  assert.throws(() => createPersistentStore(dbPath, key), /AUDIT_CHAIN_INVALID/);
  rmSync(dir, { recursive: true, force: true });
});
