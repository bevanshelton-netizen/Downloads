import { spawn } from "node:child_process";
import { mkdtemp, writeFile, readFile, readdir, rm, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, basename } from "node:path";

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

/** Uses installed ffprobe/ffmpeg binaries; writes only a private single-rendition HLS package. */
export function createFfmpegHlsProcessor({
  ffmpegPath = "ffmpeg",
  ffprobePath = "ffprobe",
  maxDurationSeconds = 4 * 60 * 60,
  timeoutMs = 30 * 60 * 1000
} = {}) {
  return async ({ bytes, payload }) => {
    const work = await mkdtemp(join(tmpdir(), "iza-tv-media-"));
    try {
      const inputPath = join(work, "source.bin");
      const outputDir = join(work, "720p");
      const playlistPath = join(outputDir, "index.m3u8");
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
      await mkdir(outputDir, { recursive: true });
      await runBinary(ffmpegPath, [
        "-hide_banner", "-nostdin", "-y", "-i", inputPath,
        "-map", "0:v:0", ...(audio ? ["-map", "0:a:0"] : ["-an"]),
        "-vf", "scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
        ...(audio ? ["-c:a", "aac", "-b:a", "128k"] : []),
        "-f", "hls", "-hls_time", "6", "-hls_playlist_type", "vod",
        "-hls_flags", "independent_segments",
        "-hls_segment_filename", join(outputDir, "segment_%05d.ts"),
        playlistPath
      ], { timeoutMs });
      const names = await readdir(outputDir);
      const mediaPlaylist = await readFile(playlistPath, "utf8");
      const validation = validateHlsMediaPlaylist(mediaPlaylist, names);
      const objects = [];
      const prefix = `tenant/${payload.tenantId}/assets/${payload.assetId}/hls/720p/`;
      for (const name of names.sort()) {
        if (name !== "index.m3u8" && !/^segment_\d{5}\.ts$/.test(name)) continue;
        const contentType = name.endsWith(".m3u8") ? "application/vnd.apple.mpegurl" : "video/mp2t";
        objects.push({ key: prefix + basename(name), bytes: new Uint8Array(await readFile(join(outputDir, name))), contentType });
      }
      const masterPlaylistKey = `tenant/${payload.tenantId}/assets/${payload.assetId}/hls/master.m3u8`;
      const master = "#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-STREAM-INF:BANDWIDTH=2500000,RESOLUTION=1280x720\n720p/index.m3u8\n";
      objects.push({ key: masterPlaylistKey, bytes: Buffer.from(master), contentType: "application/vnd.apple.mpegurl" });
      return {
        probe: { durationSeconds, videoCodec: video.codec_name, width: video.width, height: video.height, audioCodec: audio?.codec_name || null },
        masterPlaylistKey,
        objects,
        renditions: [{ name: "720p", playlistKey: prefix + "index.m3u8", segmentCount: validation.segmentCount, packagedDurationSeconds: validation.durationSeconds }]
      };
    } finally {
      await rm(work, { recursive: true, force: true });
    }
  };
}
