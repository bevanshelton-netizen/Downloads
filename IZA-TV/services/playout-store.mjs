import { randomUUID } from "node:crypto";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EVENT_TYPES = new Set(["started", "completed", "failed", "fallback", "recovered", "operator_override"]);

function requireUuid(value, label) {
  if (typeof value !== "string" || !UUID.test(value)) throw new Error("INVALID_" + label.toUpperCase() + "_UUID");
  return value;
}

function requireDate(value, label) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new Error("INVALID_" + label.toUpperCase() + "_DATE");
  return date.toISOString();
}

/** Dedicated IZA-TV playout reads and idempotent as-run writes. */
export function createIzaTvPlayoutStore({ pool }) {
  if (!pool || typeof pool.connect !== "function") throw new Error("IZA_TV_DEDICATED_POSTGRES_POOL_REQUIRED");

  async function inTenantTransaction(tenantId, operation) {
    requireUuid(tenantId, "tenant_id");
    const client = await pool.connect();
    let began = false;
    try {
      await client.query("BEGIN");
      began = true;
      await client.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
      const result = await operation(client);
      await client.query("COMMIT");
      began = false;
      return result;
    } catch (error) {
      if (began) { try { await client.query("ROLLBACK"); } catch {} }
      throw error;
    } finally { client.release(); }
  }

  return Object.freeze({
    async listRightsClearedSchedule({ tenantId, channelId, territory, deliveryMode, from, to }) {
      requireUuid(channelId, "channel_id");
      if (typeof territory !== "string" || !territory.trim() || typeof deliveryMode !== "string" || !deliveryMode.trim()) {
        throw new Error("PLAYOUT_RIGHTS_CONTEXT_REQUIRED");
      }
      const fromAt = requireDate(from, "from");
      const toAt = requireDate(to, "to");
      if (Date.parse(toAt) <= Date.parse(fromAt)) throw new Error("PLAYOUT_WINDOW_INVALID");
      return inTenantTransaction(tenantId, async client => {
        const result = await client.query(
          "SELECT e.id AS schedule_entry_id, e.tenant_id, e.schedule_version_id, e.media_asset_id, " +
          "e.starts_at, e.ends_at, e.entry_type, a.title, a.asset_kind, a.duration_seconds, " +
          "a.master_playlist_key, g.id AS rights_grant_id, g.rights_holder " +
          "FROM iza_tv.schedule_entries e " +
          "JOIN iza_tv.schedule_versions sv ON sv.tenant_id = e.tenant_id AND sv.id = e.schedule_version_id " +
          "JOIN iza_tv.channels ch ON ch.tenant_id = e.tenant_id AND ch.id = sv.channel_id " +
          "JOIN iza_tv.media_assets a ON a.tenant_id = e.tenant_id AND a.id = e.media_asset_id " +
          "JOIN iza_tv.rights_grants g ON g.tenant_id = e.tenant_id AND g.media_asset_id = a.id " +
          "WHERE e.tenant_id = $1::uuid AND sv.channel_id = $2::uuid " +
          "AND sv.state = 'published' AND ch.status IN ('scheduled', 'on_air') " +
          "AND a.qc_status = 'passed' AND a.editorial_status = 'approved' " +
          "AND g.status = 'cleared' AND g.territories @> ARRAY[$3]::text[] " +
          "AND g.delivery_modes @> ARRAY[$4]::text[] " +
          "AND g.starts_at <= e.starts_at AND g.ends_at >= e.ends_at " +
          "AND e.starts_at < $6::timestamptz AND e.ends_at > $5::timestamptz " +
          "ORDER BY e.starts_at ASC, e.position ASC",
          [tenantId, channelId, territory.trim(), deliveryMode.trim(), fromAt, toAt]
        );
        return result.rows;
      });
    },

    async recordAsRunEvent({ tenantId, id = randomUUID(), channelId, scheduleVersionId = null, scheduleEntryId = null, eventType, plannedAt = null, actualAt = new Date().toISOString(), details = {} }) {
      requireUuid(id, "event_id");
      requireUuid(channelId, "channel_id");
      if (scheduleVersionId !== null) requireUuid(scheduleVersionId, "schedule_version_id");
      if (scheduleEntryId !== null) requireUuid(scheduleEntryId, "schedule_entry_id");
      if (!EVENT_TYPES.has(eventType)) throw new Error("PLAYOUT_EVENT_TYPE_INVALID");
      if (!details || typeof details !== "object" || Array.isArray(details)) throw new Error("PLAYOUT_EVENT_DETAILS_INVALID");
      const planned = plannedAt === null ? null : requireDate(plannedAt, "planned_at");
      const actual = requireDate(actualAt, "actual_at");
      return inTenantTransaction(tenantId, async client => {
        const inserted = await client.query(
          "INSERT INTO iza_tv.playout_events " +
          "(id, tenant_id, channel_id, schedule_version_id, schedule_entry_id, event_type, planned_at, actual_at, details) " +
          "VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6, $7::timestamptz, $8::timestamptz, $9::jsonb) " +
          "ON CONFLICT (tenant_id, id) DO NOTHING RETURNING id, tenant_id, channel_id, event_type, actual_at",
          [id, tenantId, channelId, scheduleVersionId, scheduleEntryId, eventType, planned, actual, JSON.stringify(details)]
        );
        if (inserted.rowCount === 1) return { ...inserted.rows[0], inserted: true };
        const existing = await client.query(
          "SELECT id, tenant_id, channel_id, event_type, actual_at FROM iza_tv.playout_events WHERE tenant_id = $1::uuid AND id = $2::uuid",
          [tenantId, id]
        );
        if (existing.rowCount !== 1) throw new Error("PLAYOUT_EVENT_IDEMPOTENCY_CONFLICT");
        return { ...existing.rows[0], inserted: false };
      });
    }
  });
}
