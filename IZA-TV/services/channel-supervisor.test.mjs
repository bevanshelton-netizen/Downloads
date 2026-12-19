import test from "node:test";
import assert from "node:assert/strict";
import { createChannelSupervisor } from "./channel-supervisor.mjs";

const tenantId = "11111111-1111-4111-8111-111111111111";
const channelId = "22222222-2222-4222-8222-222222222222";
const configRevision = "schedule-rev-2026-12-09";

function harness(initialState = "stopped") {
  let state = initialState;
  const calls = [];
  const runtime = {
    async inspect(scope) {
      calls.push(["inspect", scope]);
      return { ...scope, state, runtimeId: "runtime-test" };
    },
    async start(args) {
      calls.push(["start", args]);
      state = "running";
      return { accepted: true };
    },
    async stop(args) {
      calls.push(["stop", args]);
      state = "stopped";
      return { accepted: true };
    }
  };
  return { supervisor: createChannelSupervisor({ runtime }), calls, setState: value => { state = value; } };
}

test("start requires scoped UUIDs and a config revision", async () => {
  const { supervisor } = harness();
  await assert.rejects(supervisor.start({ tenantId: "bad", channelId, configRevision }), /UUID_SCOPE/);
  await assert.rejects(supervisor.start({ tenantId, channelId }), /CONFIG_REVISION_REQUIRED/);
});

test("start verifies runtime state independently after adapter acceptance", async () => {
  const { supervisor, calls } = harness();
  const result = await supervisor.start({ tenantId, channelId, configRevision });
  assert.equal(result.state, "running");
  assert.equal(calls.filter(([name]) => name === "inspect").length, 2);
});

test("already-running channel is idempotent and is not started twice", async () => {
  const { supervisor, calls } = harness("running");
  const result = await supervisor.start({ tenantId, channelId, configRevision });
  assert.equal(result.state, "already-running");
  assert.equal(calls.some(([name]) => name === "start"), false);
});

test("adapter acceptance without independently observed running state is rejected", async () => {
  const { supervisor } = harness();
  const bad = createChannelSupervisor({
    runtime: {
      async inspect(scope) { return { ...scope, state: "stopped" }; },
      async start() { return { accepted: true }; },
      async stop() { return { accepted: true }; }
    }
  });
  await assert.rejects(bad.start({ tenantId, channelId, configRevision }), /START_NOT_VERIFIED/);
  assert.equal(typeof supervisor.stop, "function");
});

test("stop is scoped and verifies stopped state", async () => {
  const { supervisor, calls } = harness("running");
  const result = await supervisor.stop({ tenantId, channelId });
  assert.equal(result.state, "stopped");
  assert.equal(calls.some(([name, args]) => name === "stop" && args.tenantId === tenantId && args.channelId === channelId), true);
});

test("cross-tenant runtime snapshots are rejected", async () => {
  const supervisor = createChannelSupervisor({
    runtime: {
      async inspect() { return { tenantId: "33333333-3333-4333-8333-333333333333", channelId, state: "running" }; },
      async start() { return { accepted: true }; },
      async stop() { return { accepted: true }; }
    }
  });
  await assert.rejects(supervisor.inspect({ tenantId, channelId }), /CROSS_SCOPE/);
});

test("concurrent start requests are serialized and do not duplicate start", async () => {
  const { supervisor, calls } = harness();
  const [a, b] = await Promise.all([
    supervisor.start({ tenantId, channelId, configRevision }),
    supervisor.start({ tenantId, channelId, configRevision })
  ]);
  assert.ok(["running", "already-running"].includes(a.state));
  assert.ok(["running", "already-running"].includes(b.state));
  assert.equal(calls.filter(([name]) => name === "start").length, 1);
});

test("adapter rejection is not represented as a successful start", async () => {
  const supervisor = createChannelSupervisor({
    runtime: {
      async inspect(scope) { return { ...scope, state: "stopped" }; },
      async start() { return { accepted: false }; },
      async stop() { return { accepted: true }; }
    }
  });
  await assert.rejects(supervisor.start({ tenantId, channelId, configRevision }), /START_NOT_ACCEPTED/);
});
