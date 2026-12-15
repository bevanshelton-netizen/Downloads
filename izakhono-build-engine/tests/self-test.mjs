import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { spawnSync } from "node:child_process";

const here = dirname(fileURLToPath(import.meta.url));
const engine = readFileSync(join(here, "..", "engine.mjs"), "utf8");
const backup = readFileSync(join(here, "..", "backup-five.mjs"), "utf8");
const peerSetup = readFileSync(join(here, "..", "configure-node02-peer.mjs"), "utf8");
const plan = JSON.parse(readFileSync(join(here, "..", "config", "build-plan.example.json"), "utf8"));
const targets = JSON.parse(readFileSync(join(here, "..", "config", "five-backups.example.json"), "utf8"));

assert.equal(plan.schema, "izakhono.build-plan/v1");
assert.equal(plan.backup.requiredCopies, 5);
assert.equal(plan.project.id, plan.project.name);
assert.ok(plan.build.commands.every(x => Array.isArray(x.run) && typeof x.network === "boolean"));
assert.ok(plan.build.commands.every(x => x.network === false || x.run[0] === "npm"));
assert.ok(plan.build.commands.every(x => ["npm", "node", "python3", "make"].includes(x.run[0])));
assert.equal(targets.schema, "izakhono.build-engine.backups/v1");
assert.equal(targets.requiredCopies, 5);
assert.equal(targets.targets.length, 5);
assert.equal(new Set(targets.targets.map(x => x.kind)).size, 5);
assert.deepEqual(new Set(targets.targets.map(x => x.kind)), new Set([
  "primary-encrypted", "separate-physical-disk", "separate-nas", "node02-replica", "offline-rotation"
]));
assert.equal(targets.targets.find(x => x.kind === "node02-replica").peerName, "node02");
assert.match(engine, /FIVE_BACKUP_GATE_FAILED_DEPLOYMENT_BLOCKED/);
assert.match(engine, /FIVE_BACKUP_PREFLIGHT_FAILED/);
assert.match(engine, /BUILD_ALREADY_RUNNING_FOR_PROJECT/);
assert.match(engine, /backup-five\.mjs.*plan\.project\.id.*--preflight/s);
assert.match(engine, /PrivateNetwork=yes/);
assert.match(engine, /NoNewPrivileges=yes/);
assert.match(engine, /ProtectSystem=strict/);
assert.match(engine, /deployment-receipt/);
assert.match(engine, /chown.*izakhono-build/s);
assert.match(engine, /\/etc\/izakhono\/apps\//);
assert.match(engine, /backupCurrent/);
assert.match(engine, /if \(previousMoved && existsSync\(previousCurrent\)\) renameSync\(previousCurrent, backupCurrent\)/);
assert.match(engine, /let activated = false/);
const backupGateIndex = engine.indexOf("FIVE_BACKUP_GATE_FAILED_DEPLOYMENT_BLOCKED");
const previousCleanupIndex = engine.indexOf("rmSync(previousCurrent, { recursive: true, force: true })");
assert.ok(backupGateIndex >= 0 && previousCleanupIndex > backupGateIndex,
  "previous recovery state must not be deleted before the five-backup gate");
assert.match(engine, /if \(!activated\) \{[\s\S]*?rmSync\(backupCurrent, \{ recursive: true, force: true \}\)[\s\S]*?renameSync\(previousCurrent, backupCurrent\)/);
assert.match(backup, /BACKUP_PREFLIGHT_PASS/);
assert.match(backup, /BACKUP_TARGETS_SHARE_FILESYSTEM/);
assert.match(backup, /BACKUP_TARGETS_SHARE_PHYSICAL_FAILURE_DOMAIN/);
assert.match(backup, /BACKUP_TARGET_NOT_DURABLE/);
assert.match(backup, /BACKUP_TARGET_REQUIRES_BLOCK_DEVICE/);
assert.match(backup, /BACKUP_TARGET_REQUIRES_REMOTE_HOST/);
assert.match(backup, /THREE_EXTERNAL_BACKUP_COPIES_NOT_REPORTED/);
assert.match(backup, /NODE02_REPLICA_COPY_NOT_VERIFIED/);
assert.match(backup, /NODE02_REPLICA_MUST_BE_A_SEPARATE_HTTPS_HOST/);
assert.match(backup, /NODE02_REPLICA_REMOTE_HEALTH_FAILED/);
assert.match(backup, /setName = "build-" \+ project/);
assert.match(peerSetup, /NODE02_HOST_NOT_IN_REPLICA_TARGET_ALLOWLIST/);
assert.match(peerSetup, /NODE02_RECEIVER_NOT_HEALTHY/);
assert.doesNotMatch(engine, /VERCEL_TOKEN|CLOUDFLARE_API_TOKEN|SUPABASE_SERVICE_ROLE_KEY/);
const validation = spawnSync(process.execPath, [
  join(here, "..", "engine.mjs"),
  "validate",
  join(here, "..", "config", "build-plan.example.json")
], { encoding: "utf8" });
assert.equal(validation.status, 0, validation.stderr);
assert.match(validation.stdout, /BUILD_PLAN_VALID example-app/);
console.log("IZAKHONO BUILD ENGINE SELF-TEST: PASS");
