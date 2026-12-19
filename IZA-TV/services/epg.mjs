const MAX_ENTRIES = 5000;

function instant(value, label) {
  const time = new Date(value).getTime();
  if (!Number.isFinite(time)) throw new Error(`INVALID_${label.toUpperCase()}`);
  return time;
}

function xmlEscape(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;"
  })[char]);
}

function xmltvTime(value) {
  const date = new Date(value);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
  }).formatToParts(date);
  const get = type => parts.find(part => part.type === type)?.value;
  return `${get("year")}${get("month")}${get("day")}${get("hour")}${get("minute")}${get("second")} +0000`;
}

/** Build a deterministic channel EPG from a published, tenant-scoped schedule snapshot. */
export function buildEpg({ tenantId, channel, entries, from, to, generatedAt = new Date() }) {
  if (!tenantId || !channel?.id || channel.tenantId !== tenantId) throw new Error("EPG_TENANT_CHANNEL_MISMATCH");
  const start = instant(from, "from");
  const end = instant(to, "to");
  if (end <= start || end - start > 31 * 86400000) throw new Error("INVALID_EPG_WINDOW");
  if (!Array.isArray(entries) || entries.length > MAX_ENTRIES) throw new Error("INVALID_EPG_ENTRIES");

  const selected = entries
    .filter(item => item.tenantId === tenantId && item.channelId === channel.id)
    .map(item => ({ ...item, start: instant(item.startsAt, "entry_start"), stop: instant(item.endsAt, "entry_end") }))
    .filter(item => item.stop > start && item.start < end)
    .sort((a, b) => a.start - b.start || String(a.id).localeCompare(String(b.id)));

  for (let i = 0; i < selected.length; i += 1) {
    if (selected[i].stop <= selected[i].start) throw new Error("INVALID_EPG_ENTRY_DURATION");
    if (i > 0 && selected[i].start < selected[i - 1].stop) throw new Error("EPG_SCHEDULE_OVERLAP");
  }

  const generated = new Date(generatedAt);
  if (!Number.isFinite(generated.getTime())) throw new Error("INVALID_EPG_GENERATED_AT");
  const programmes = selected.map(item => {
    if (!item.title || !item.assetId || item.status !== "published") throw new Error("EPG_ENTRY_NOT_PUBLISHED");
    const programmeStart = Math.max(item.start, start);
    const programmeStop = Math.min(item.stop, end);
    return {
      id: item.id,
      assetId: item.assetId,
      title: item.title,
      description: item.description || "",
      start: new Date(programmeStart).toISOString(),
      stop: new Date(programmeStop).toISOString(),
      startUtc: xmltvTime(programmeStart),
      stopUtc: xmltvTime(programmeStop)
    };
  });

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<tv generator-info-name="IZA-TV EPG" date="${xmltvTime(generated)}">`,
    `  <channel id="${xmlEscape(channel.id)}"><display-name>${xmlEscape(channel.name || channel.id)}</display-name></channel>`,
    ...programmes.map(item => `  <programme start="${item.startUtc}" stop="${item.stopUtc}" channel="${xmlEscape(channel.id)}"><title>${xmlEscape(item.title)}</title>${item.description ? `<desc>${xmlEscape(item.description)}</desc>` : ""}</programme>`),
    "</tv>"
  ].join("\n");

  return {
    tenantId, channelId: channel.id, generatedAt: generated.toISOString(),
    window: { from: new Date(start).toISOString(), to: new Date(end).toISOString() },
    timezone: "UTC",
    programmeCount: programmes.length,
    programmes,
    xmltv: xml
  };
}
