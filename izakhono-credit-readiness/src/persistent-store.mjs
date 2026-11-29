import { createCipheriv, createDecipheriv, createHash, randomUUID } from "node:crypto";
import { chmodSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

const ZERO_HASH = "0".repeat(64);

function digest(value) {
  return createHash("sha256").update(value).digest("hex");
}

function eventPayload(event) {
  return JSON.stringify({
    occurredAt: event.occurredAt,
    actorId: event.actorId,
    action: event.action,
    targetId: event.targetId,
    previousHash: event.previousHash
  });
}

export function createPersistentStore(dbPath, keyBase64) {
  const key = Buffer.from(String(keyBase64 || ""), "base64");
  if (key.length !== 32) throw new Error("CREDIT_READINESS_ENCRYPTION_KEY must be base64 for exactly 32 bytes");

  const path = resolve(dbPath || "./data/credit-readiness.sqlite");
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  try { chmodSync(dirname(path), 0o700); } catch {}
  const db = new DatabaseSync(path);
  db.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA secure_delete=ON;");
  db.exec(
    "CREATE TABLE IF NOT EXISTS profiles (" +
    "id TEXT PRIMARY KEY, owner_user_id TEXT NOT NULL, payload_ciphertext TEXT NOT NULL, " +
    "payload_iv TEXT NOT NULL, payload_tag TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL" +
    ");" +
    "CREATE INDEX IF NOT EXISTS profiles_owner_idx ON profiles(owner_user_id, updated_at DESC);" +
    "CREATE TABLE IF NOT EXISTS audit_events (" +
    "id INTEGER PRIMARY KEY AUTOINCREMENT, occurred_at TEXT NOT NULL, actor_id TEXT NOT NULL, " +
    "action TEXT NOT NULL, target_id TEXT NOT NULL, previous_hash TEXT NOT NULL, event_hash TEXT NOT NULL" +
    ");"
  );
  try { chmodSync(path, 0o600); } catch {}

  function encrypt(value) {
    const iv = cryptoRandom(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    const ciphertext = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
    return { ciphertext: ciphertext.toString("base64"), iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64") };
  }

  function decrypt(row) {
    const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(row.payload_iv, "base64"));
    decipher.setAuthTag(Buffer.from(row.payload_tag, "base64"));
    const plaintext = Buffer.concat([
      decipher.update(Buffer.from(row.payload_ciphertext, "base64")),
      decipher.final()
    ]).toString("utf8");
    return JSON.parse(plaintext);
  }

  function appendEvent(actorId, action, targetId) {
    const last = db.prepare("SELECT event_hash FROM audit_events ORDER BY id DESC LIMIT 1").get();
    const event = {
      occurredAt: new Date().toISOString(),
      actorId,
      action,
      targetId,
      previousHash: last?.event_hash || ZERO_HASH
    };
    const eventHash = digest(eventPayload(event));
    db.prepare(
      "INSERT INTO audit_events(occurred_at,actor_id,action,target_id,previous_hash,event_hash) VALUES(?,?,?,?,?,?)"
    ).run(event.occurredAt, actorId, action, targetId, event.previousHash, eventHash);
  }

  function verifyAuditChain() {
    const rows = db.prepare("SELECT occurred_at,actor_id,action,target_id,previous_hash,event_hash FROM audit_events ORDER BY id").all();
    let previousHash = ZERO_HASH;
    for (const row of rows) {
      const event = {
        occurredAt: row.occurred_at,
        actorId: row.actor_id,
        action: row.action,
        targetId: row.target_id,
        previousHash
      };
      if (row.previous_hash !== previousHash || digest(eventPayload(event)) !== row.event_hash) return false;
      previousHash = row.event_hash;
    }
    return true;
  }

  if (!verifyAuditChain()) {
    db.close();
    throw new Error("CREDIT_READINESS_AUDIT_CHAIN_INVALID");
  }

  return {
    create(ownerId, profile) {
      const id = randomUUID();
      const now = new Date().toISOString();
      const encrypted = encrypt(profile);
      db.exec("BEGIN IMMEDIATE");
      try {
        db.prepare(
          "INSERT INTO profiles(id,owner_user_id,payload_ciphertext,payload_iv,payload_tag,created_at,updated_at) VALUES(?,?,?,?,?,?,?)"
        ).run(id, ownerId, encrypted.ciphertext, encrypted.iv, encrypted.tag, now, now);
        appendEvent(ownerId, "profile.created", id);
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
      return { id, profile, createdAt: now };
    },
    get(ownerId, id) {
      const row = db.prepare(
        "SELECT id,owner_user_id,payload_ciphertext,payload_iv,payload_tag,created_at,updated_at FROM profiles WHERE id=? AND owner_user_id=?"
      ).get(id, ownerId);
      if (!row) return null;
      return { id: row.id, profile: decrypt(row), createdAt: row.created_at, updatedAt: row.updated_at };
    },
    recordAssessment(ownerId, id) {
      const exists = db.prepare("SELECT 1 AS ok FROM profiles WHERE id=? AND owner_user_id=?").get(id, ownerId);
      if (!exists) return false;
      appendEvent(ownerId, "profile.assessment.generated", id);
      return true;
    },
    delete(ownerId, id) {
      db.exec("BEGIN IMMEDIATE");
      try {
        const result = db.prepare("DELETE FROM profiles WHERE id=? AND owner_user_id=?").run(id, ownerId);
        if (Number(result.changes) > 0) appendEvent(ownerId, "profile.deleted", id);
        db.exec("COMMIT");
        return Number(result.changes) > 0;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    verifyAuditChain,
    close() { db.close(); }
  };
}

function cryptoRandom(size) {
  return globalThis.crypto.getRandomValues(new Uint8Array(size));
}
