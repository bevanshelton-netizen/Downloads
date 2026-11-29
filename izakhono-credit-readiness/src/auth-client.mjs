export async function authenticateRequest(req, authNodeUrl, requiredPermission) {
  const authorization = String(req.headers.authorization || "");
  if (!authorization.startsWith("Bearer ")) {
    return { ok: false, status: 401, error: "Authentication required" };
  }
  const token = authorization.slice(7).trim();
  if (!token || token.length > 4096) {
    return { ok: false, status: 401, error: "Authentication required" };
  }

  let response;
  try {
    response = await fetch(new URL("/v1/me", authNodeUrl), {
      method: "GET",
      headers: { authorization: "Bearer " + token, accept: "application/json" },
      signal: AbortSignal.timeout(4000)
    });
  } catch {
    return { ok: false, status: 503, error: "Identity service unavailable" };
  }
  if (response.status === 401) return { ok: false, status: 401, error: "Authentication required" };
  if (!response.ok) return { ok: false, status: 503, error: "Identity service unavailable" };

  let data;
  try { data = await response.json(); } catch {
    return { ok: false, status: 503, error: "Identity service returned an invalid response" };
  }
  const user = data?.user;
  if (!user || typeof user.id !== "string" || user.status !== "active" || user.emailVerified !== true) {
    return { ok: false, status: 403, error: "An active, verified account is required" };
  }
  const permissions = Array.isArray(user.permissions) ? user.permissions : [];
  if (!permissions.includes(requiredPermission) && !permissions.includes("auth.admin")) {
    return { ok: false, status: 403, error: "Permission denied" };
  }
  return { ok: true, user: { id: user.id, email: user.email, permissions } };
}
