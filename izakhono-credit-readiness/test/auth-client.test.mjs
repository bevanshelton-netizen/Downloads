import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { authenticateRequest } from "../src/auth-client.mjs";

test("requires a verified user and the requested permission", async () => {
  const identity = createServer((req, res) => {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({
      user: {
        id: "user-1",
        email: "owner@example.test",
        status: "active",
        emailVerified: true,
        permissions: ["funding.profile.read"]
      }
    }));
  });
  await new Promise(resolve => identity.listen(0, "127.0.0.1", resolve));
  const address = identity.address();
  try {
    const noToken = await authenticateRequest({ headers: {} }, "http://127.0.0.1:" + address.port, "funding.profile.read");
    assert.equal(noToken.status, 401);
    const allowed = await authenticateRequest(
      { headers: { authorization: "Bearer valid-test-token" } },
      "http://127.0.0.1:" + address.port,
      "funding.profile.read"
    );
    assert.equal(allowed.ok, true);
    const denied = await authenticateRequest(
      { headers: { authorization: "Bearer valid-test-token" } },
      "http://127.0.0.1:" + address.port,
      "funding.profile.write"
    );
    assert.equal(denied.status, 403);
  } finally {
    await new Promise(resolve => identity.close(resolve));
  }
});
