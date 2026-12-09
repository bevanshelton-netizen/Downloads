import { spawn } from "node:child_process";
import { mkdtemp, writeFile, readFile, readdir, rm, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, basename } from "node:path";

const LADDER = Object.freeze([
  { name: "360p", width: 640, height: 360, videoBitrate: "800k", maxRate: "900k", buffer: "1600k", audioBitrate: "96k", bandwidth: 1000000 },
  { name: "720p", width: 1280, height: 720, videoBitrate: "2500k", maxRate: "2800k", buffer: "5000k", audioBitrate: "128k", bandwidth: 3000000 },
  { name: "1080p", width: 1920, height: 1080, videoBitrate: "5000k", maxRate: "5500k", buffer: "10000k", audioBitrate: "192k", bandwidth: 6000000 }
]);

function runBinary(binary, args, { timeoutMs = 30 * 60 * 1000, maxOutputBytes = 2 * 1024 * 1024 } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    let stdout = "", stderr = "", settled = false;
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      finish(new Error(`${binary.toUpperCase()}_TIMEOUT`));
    }, timeoutMs);
    function finish(error, result) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error); else resolve(result);
    }
    child.stdout.on("data", chunk => {
      stdout += chunk.toString();
      if (stdout.length > maxOutputBytes) child.kill("SIGKILL");
    });
    child.stderr.on("data", chunk => {
      stderr += chunk.toString();
      if (stderr.length > maxOutputBytes) stderr = stderr.slice(-maxOutputBytes);
    });
    child.on("error", error => finish(error));
    child.on("close", code => code === 0
      ? finish(null, { stdout, stderr })
      : finish(new Error(`${binary.toUpperCase()}_EXIT_${code}: ${stderr.slice(-4000)}`)));
  });
}

export function validateHlsMediaPlaylist(playlist, files) {
  if (typeof playlist !== "string" || !playlist.startsWith("#EXTM3U") || !playlist.includes("#EXT-X-ENDLIST")) {
    throw new Error("HLS_PLAYLIST_INCOMPLETE");
  }
  const segments = [];
  for (const line of playlist.split(/\r?\n/).map(value => value.trim()).filter(Boolean)) {
    if (line.startsWith("#")) continue;
    if (line.includes("/") || line.includes("\\") || line.includes("..") || !/^[A-Za-z0-9_.-]+\.ts$/.test(line)) {
      throw new Error("HLS_SEGMENT_PATH_INVALID");
    }
    segments.push(line);
  }
  if (segments.length === 0 || segments.some(segment => !files.includes(segment))) {
    throw new Error("HLS_SEGMENT_MISSING");
  }
  const durations = [...playlist.matchAll(/#EXTINF:([0-9.]+),/g)].map(match => Number(match[1]));
  if (durations.length !== segments.length || durations.some(value => !Number.isFinite(value) || value <= 0)) {
    throw new Error("HLS_SEGMENT_DURATION_INVALID");
  }
  return { segmentCount: segments.length, durationSeconds: durations.reduce((sum, value) => sum + value, 0) };
}

export function buildHlsMasterPlaylist(renditions, hasAudio = true) {
  if (!Array.isArray(renditions) || renditions.length === 0) throw new Error("HLS_RENDITIONS_REQUIRED");
  const seen = new Set();
  const lines = ["#EXTM3U", "#EXT-X-VERSION:3"];
  for (const rendition of renditions) {
    if (!rendition || !/^[a-z0-9]+p$/.test(rendition.name || "") ||
        !Number.isSafeInteger(rendition.bandwidth) || rendition.bandwidth <= 0 ||
        !Number.isSafeInteger(rendition.width) || !Number.isSafeInteger(rendition.height) ||
        seen.has(rendition.name)) throw new Error("HLS_RENDITION_INVALID");
    seen.add(rendition.name);
    const codecs = hasAudio ? "avc1.4d401f,mp4a.40.2" : "avc1.4d401f";
    lines.push(`#EXT-X-STREAM-INF:BANDWIDTH=${rendition.bandwidth},AVERAGE-BANDWIDTH=${Math.floor(rendition.bandwidth * 0.85)},RESOLUTION=${rendition.width}x${rendition.height},CODECS="${codecs}"`);
    lines.push(`${rendition.name}/index.m3u8`);
  }
  return lines.join("\n") + "\n";
}

/** Creates private 360p/720p/1080p HLS VOD renditions; no public delivery is performed. */
export function createFfmpegHlsProcessor({
  ffmpegPath = "ffmpeg",
  ffprobePath = "ffprobe",
  maxDurationSeconds = 4 * 60 * 60,
  timeoutMs = 30 * 60 * 1000,
  profiles = LADDER
} = {}) {
  if (!Array.isArray(profiles) || profiles.length === 0) throw new Error("HLS_PROFILES_REQUIRED");
  return async ({ bytes, payload }) => {
    const work = await mkdtemp(join(tmpdir(), "iza-tv-media-"));
    try {
      const inputPath = join(work, "source.bin");
      await writeFile(inputPath, bytes, { flag: "wx" });
      const probeResult = await runBinary(ffprobePath, [
        "-v", "error", "-show_entries", "format=duration:stream=codec_type,codec_name,width,height",
        "-of", "json", inputPath
      ], { timeoutMs: Math.min(timeoutMs, 120000) });
      let probe;
      try { probe = JSON.parse(probeResult.stdout); } catch { throw new Error("FFPROBE_INVALID_JSON"); }
      const streams = Array.isArray(probe.streams) ? probe.streams : [];
      const video = streams.find(stream => stream.codec_type === "video");
      const audio = streams.find(stream => stream.codec_type === "audio");
      const durationSeconds = Number(probe.format?.duration);
      if (!video || !Number.isFinite(durationSeconds) || durationSeconds <= 0 || durationSeconds > maxDurationSeconds) {
        throw new Error("MEDIA_PROBE_REJECTED");
      }

      const objects = [];
      const renditions = [];
      for (const profile of profiles) {
        if (!/^[a-z0-9]+p$/.test(profile.name || "") ||
            !Number.isSafeInteger(profile.width) || !Number.isSafeInteger(profile.height) ||
            !profile.videoBitrate || !profile.maxRate || !profile.buffer || !profile.audioBitrate ||
            !Number.isSafeInteger(profile.bandwidth)) throw new Error("HLS_PROFILE_INVALID");
        const outputDir = join(work, profile.name);
        const playlistPath = join(outputDir, "index.m3u8");
        await mkdir(outputDir, { recursive: true });
        const args = [
          "-hide_banner", "-nostdin", "-y", "-i", inputPath,
          "-map", "0:v:0", ...(audio ? ["-map", "0:a:0"] : ["-an"]),
          "-vf", `scale=${profile.width}:${profile.height}:force_original_aspect_ratio=decrease,pad=${profile.width}:${profile.height}:(ow-iw)/2:(oh-ih)/2`,
          "-c:v", "libx264", "-preset", "veryfast", "-profile:v", "main",
          "-b:v", profile.videoBitrate, "-maxrate", profile.maxRate, "-bufsize", profile.buffer,
          "-g", "48", "-keyint_min", "48", "-sc_threshold", "0",
          ...(audio ? ["-c:a", "aac", "-b:a", profile.audioBitrate] : []),
          "-f", "hls", "-hls_time", "6", "-hls_playlist_type", "vod",
          "-hls_flags", "independent_segments",
          "-hls_segment_filename", join(outputDir, "segment_%05d.ts"),
          playlistPath
        ];
        await runBinary(ffmpegPath, args, { timeoutMs });
        const names = await readdir(outputDir);
        const mediaPlaylist = await readFile(playlistPath, "utf8");
        const validation = validateHlsMediaPlaylist(mediaPlaylist, names);
        const prefix = `tenant/${payload.tenantId}/assets/${payload.assetId}/hls/${profile.name}/`;
        for (const name of names.sort()) {
          if (name !== "index.m3u8" && !/^segment_\d{5}\.ts$/.test(name)) continue;
          const contentType = name.endsWith(".m3u8") ? "application/vnd.apple.mpegurl" : "video/mp2t";
          objects.push({ key: prefix + basename(name), bytes: new Uint8Array(await readFile(join(outputDir, name))), contentType });
        }
        renditions.push({
          name: profile.name, width: profile.width, height: profile.height,
          bandwidth: profile.bandwidth, playlistKey: prefix + "index.m3u8",
          segmentCount: validation.segmentCount, packagedDurationSeconds: validation.durationSeconds
        });
      }

      const masterPlaylistKey = `tenant/${payload.tenantId}/assets/${payload.assetId}/hls/master.m3u8`;
      objects.push({
        key: masterPlaylistKey,
        bytes: Buffer.from(buildHlsMasterPlaylist(renditions, Boolean(audio))),
        contentType: "application/vnd.apple.mpegurl"
      });
      return {
        probe: { durationSeconds, videoCodec: video.codec_name, width: video.width, height: video.height, audioCodec: audio?.codec_name || null },
        masterPlaylistKey, objects, renditions
      };
    } finally {
      await rm(work, { recursive: true, force: true });
    }
  };
}
