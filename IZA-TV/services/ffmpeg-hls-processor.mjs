import { spawn as nodeSpawn } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, isAbsolute } from "node:path";

const MAX_SOURCE_BYTES = 2 * 1024 * 1024 * 1024;
const MAX_PROBE_OUTPUT = 2 * 1024 * 1024;
const MAX_TOOL_OUTPUT = 4 * 1024 * 1024;
const MAX_DURATION_SECONDS = 4 * 60 * 60;

function assertExecutable(value, label) {
  if (typeof value !== "string" || !value.trim() || value.includes("\0")) {
    throw new Error(label + "_PATH_REQUIRED");
  }
  return value;
}

function collect(stream, limit, chunks, state) {
  stream?.on("data", chunk => {
    state.bytes += chunk.length;
    if (state.bytes > limit) {
      state.overflow = true;
      return;
    }
    chunks.push(Buffer.from(chunk));
  });
}

export function runMediaTool(executable, args, {
  spawnImpl = nodeSpawn,
  timeoutMs = 30 * 60 * 1000,
  maxOutputBytes = MAX_TOOL_OUTPUT,
  signal
} = {}) {
  assertExecutable(executable, "MEDIA_TOOL");
  if (!Array.isArray(args) || args.some(arg => typeof arg !== "string" || arg.includes("\0"))) {
    throw new Error("MEDIA_TOOL_ARGUMENTS_INVALID");
  }
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 2 * 60 * 60 * 1000) {
    throw new Error("MEDIA_TOOL_TIMEOUT_INVALID");
  }
  if (!Number.isSafeInteger(maxOutputBytes) || maxOutputBytes < 1024 || maxOutputBytes > 16 * 1024 * 1024) {
    throw new Error("MEDIA_TOOL_OUTPUT_LIMIT_INVALID");
  }
  if (signal?.aborted) return Promise.reject(new Error("MEDIA_TOOL_ABORTED"));

  return new Promise((resolvePromise, rejectPromise) => {
    let child;
    let settled = false;
    let timer;
    const stdout = [], stderr = [];
    const stdoutState = { bytes: 0, overflow: false };
    const stderrState = { bytes: 0, overflow: false };
    const finish = (error, result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      if (error) rejectPromise(error);
      else resolvePromise(result);
    };
    const onAbort = () => {
      child?.kill("SIGKILL");
      finish(new Error("MEDIA_TOOL_ABORTED"));
    };
    try {
      child = spawnImpl(executable, args, {
        shell: false,
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"]
      });
    } catch (error) {
      finish(new Error("MEDIA_TOOL_SPAWN_FAILED: " + String(error?.message || error)));
      return;
    }
    collect(child.stdout, maxOutputBytes, stdout, stdoutState);
    collect(child.stderr, maxOutputBytes, stderr, stderrState);
    child.once("error", error => finish(new Error("MEDIA_TOOL_SPAWN_FAILED: " + String(error?.message || error))));
    child.once("close", (code, exitSignal) => {
      if (stdoutState.overflow || stderrState.overflow) {
        finish(new Error("MEDIA_TOOL_OUTPUT_LIMIT_EXCEEDED"));
      } else if (code !== 0) {
        finish(new Error("MEDIA_TOOL_EXIT_" + String(code) + (exitSignal ? "_" + exitSignal : "")));
      } else {
        finish(null, { stdout: Buffer.concat(stdout), stderr: Buffer.concat(stderr) });
      }
    });
    timer = setTimeout(() => {
      child.kill("SIGKILL");
      finish(new Error("MEDIA_TOOL_TIMEOUT"));
    }, timeoutMs);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function parseProbe(raw) {
  let data;
  try { data = JSON.parse(raw.toString("utf8")); }
  catch { throw new Error("FFPROBE_OUTPUT_INVALID"); }
  const video = data.streams?.find(stream => stream.codec_type === "video");
  const duration = Number(data.format?.duration);
  if (!video || !Number.isFinite(duration) || duration <= 0 || duration > MAX_DURATION_SECONDS ||
      !Number.isSafeInteger(Number(video.width)) || !Number.isSafeInteger(Number(video.height)) ||
      Number(video.width) < 16 || Number(video.height) < 16 ||
      typeof video.codec_name !== "string" || !/^[A-Za-z0-9_.-]{1,32}$/.test(video.codec_name)) {
    throw new Error("SOURCE_MEDIA_PROBE_REJECTED");
  }
  return { durationSeconds: duration, width: Number(video.width), height: Number(video.height), videoCodec: video.codec_name };
}

function playlistDurations(text) {
  return [...text.matchAll(/#EXTINF:([0-9.]+),/g)].map(match => Number(match[1]));
}

export function validateAlignedRenditionTimelines(timelines, toleranceSeconds = 0.25) {
  if (!Array.isArray(timelines) || timelines.length < 1 ||
      !Number.isFinite(toleranceSeconds) || toleranceSeconds < 0 || toleranceSeconds > 2 ||
      timelines.some(items => !Array.isArray(items) || items.length < 1 ||
        items.some(value => !Number.isFinite(value) || value <= 0))) {
    throw new Error("HLS_RENDITION_TIMELINE_INVALID");
  }
  const reference = timelines[0];
  for (const timeline of timelines.slice(1)) {
    if (timeline.length !== reference.length ||
        timeline.some((duration, index) => Math.abs(duration - reference[index]) > toleranceSeconds)) {
      throw new Error("FFMPEG_HLS_RENDITION_ALIGNMENT_FAILED");
    }
  }
  return true;
}

function even(value) { return Math.max(2, Math.floor(value / 2) * 2); }

const RENDITION_PROFILES = [
  { height: 360, videoBitrate: "800k", maxRate: "856k", buffer: "1200k", audioBitrate: "96k", peakBandwidth: 952000 },
  { height: 720, videoBitrate: "2500k", maxRate: "2675k", buffer: "3750k", audioBitrate: "128k", peakBandwidth: 2803000 },
  { height: 1080, videoBitrate: "5000k", maxRate: "5350k", buffer: "7500k", audioBitrate: "192k", peakBandwidth: 5542000 }
];

export function buildRenditionLadder(source) {
  if (!source || !Number.isSafeInteger(source.width) || !Number.isSafeInteger(source.height) ||
      source.width < 16 || source.height < 16) throw new Error("SOURCE_DIMENSIONS_INVALID");
  return RENDITION_PROFILES.filter(profile => profile.height <= source.height).map(profile => {
    const scale = Math.min(1, profile.height / source.height, 1920 / source.width);
    const width = even(source.width * scale);
    const height = even(source.height * scale);
    return { ...profile, name: height + "p", width, height };
  });
}

export function buildMasterPlaylist(renditions) {
  if (!Array.isArray(renditions) || renditions.length < 1) throw new Error("HLS_RENDITIONS_REQUIRED");
  const lines = ["#EXTM3U", "#EXT-X-VERSION:3"];
  for (const rendition of renditions) {
    const bandwidth = rendition.peakBandwidth ?? rendition.bandwidth;
    if (!/^[0-9]+p$/.test(rendition.name) ||
        !Number.isSafeInteger(rendition.width) || !Number.isSafeInteger(rendition.height) ||
        !Number.isSafeInteger(bandwidth) || bandwidth < 1) {
      throw new Error("HLS_RENDITION_METADATA_INVALID");
    }
    lines.push("#EXT-X-STREAM-INF:BANDWIDTH=" + bandwidth +
      ",RESOLUTION=" + rendition.width + "x" + rendition.height);
    lines.push(rendition.name + "/index.m3u8");
  }
  return lines.join("\n") + "\n";
}

export function createFfmpegHlsProcessor({
  ffmpegPath = "ffmpeg",
  ffprobePath = "ffprobe",
  spawnImpl = nodeSpawn,
  tempRoot = tmpdir(),
  timeoutMs = 30 * 60 * 1000
} = {}) {
  assertExecutable(ffmpegPath, "FFMPEG");
  assertExecutable(ffprobePath, "FFPROBE");
  if (typeof tempRoot !== "string" || !isAbsolute(tempRoot)) {
    throw new Error("MEDIA_TEMP_ROOT_MUST_BE_ABSOLUTE");
  }

  return async function processVideo({ bytes, payload, scope, signal }) {
    if (!(bytes instanceof Uint8Array) || bytes.byteLength < 1 || bytes.byteLength > MAX_SOURCE_BYTES) {
      throw new Error("SOURCE_MEDIA_SIZE_INVALID");
    }
    if (!payload || payload.tenantId !== scope?.tenantId || payload.assetId !== scope?.assetId ||
        scope?.brandId !== "iza-tv") {
      throw new Error("MEDIA_PROCESSOR_SCOPE_MISMATCH");
    }

    const workspace = await mkdtemp(join(tempRoot, "iza-tv-media-"));
    try {
      const input = join(workspace, "source.bin");
      const output = join(workspace, "hls");
      await mkdir(output);
      await writeFile(input, Buffer.from(bytes), { flag: "wx", mode: 0o600 });

      const probeResult = await runMediaTool(ffprobePath, [
        "-v", "error", "-show_entries", "format=duration:stream=codec_type,codec_name,width,height",
        "-of", "json", input
      ], { spawnImpl, timeoutMs: Math.min(timeoutMs, 120000), maxOutputBytes: MAX_PROBE_OUTPUT, signal });
      const source = parseProbe(probeResult.stdout);


      const ladder = buildRenditionLadder(source);
      if (!ladder.length) throw new Error("SOURCE_BELOW_MINIMUM_RENDITION");
      const renditions = [];
      const renditionTimelines = [];
      const allObjects = [];
      const assetPrefix = "tenant/" + scope.tenantId + "/assets/" + scope.assetId + "/hls/";

      for (const rendition of ladder) {
        const renditionDir = join(output, rendition.name);
        await mkdir(renditionDir);
        const playlistPath = join(renditionDir, "index.m3u8");
        const segmentPattern = join(renditionDir, "segment%05d.ts");
        await runMediaTool(ffmpegPath, [
          "-nostdin", "-hide_banner", "-y", "-i", input,
          "-map", "0:v:0", "-map", "0:a:0?",
          "-vf", "scale=" + rendition.width + ":" + rendition.height,
          "-force_key_frames", "expr:gte(t,n_forced*6)", "-sc_threshold", "0",
          "-c:v", "libx264", "-preset", "veryfast", "-profile:v", "main",
          "-pix_fmt", "yuv420p", "-b:v", rendition.videoBitrate,
          "-maxrate", rendition.maxRate, "-bufsize", rendition.buffer,
          "-c:a", "aac", "-b:a", rendition.audioBitrate, "-ac", "2",
          "-f", "hls", "-hls_time", "6", "-hls_playlist_type", "vod",
          "-hls_flags", "independent_segments",
          "-hls_segment_filename", segmentPattern, playlistPath
        ], { spawnImpl, timeoutMs, maxOutputBytes: MAX_TOOL_OUTPUT, signal });

        const renditionText = await readFile(playlistPath, "utf8");
        if (!renditionText.startsWith("#EXTM3U") || !renditionText.includes("#EXT-X-ENDLIST")) {
          throw new Error("FFMPEG_HLS_PLAYLIST_INCOMPLETE");
        }
        const durations = playlistDurations(renditionText);
        const segmentNames = renditionText.split(/\r?\n/).map(line => line.trim())
          .filter(line => line && !line.startsWith("#"));
        if (!durations.length || durations.length !== segmentNames.length ||
            durations.some(value => !Number.isFinite(value) || value <= 0) ||
            segmentNames.some(name => !/^[A-Za-z0-9_.-]+\.ts$/.test(name))) {
          throw new Error("FFMPEG_HLS_SEGMENT_LIST_INVALID");
        }

        const renditionKey = assetPrefix + rendition.name + "/";
        allObjects.push({
          key: renditionKey + "index.m3u8",
          bytes: new Uint8Array(Buffer.from(renditionText)),
          contentType: "application/vnd.apple.mpegurl"
        });
        for (const name of segmentNames) {
          const segment = await readFile(join(renditionDir, name));
          if (!segment.length) throw new Error("FFMPEG_HLS_EMPTY_SEGMENT");
          allObjects.push({
            key: renditionKey + name,
            bytes: new Uint8Array(segment),
            contentType: "video/mp2t"
          });
        }
        renditionTimelines.push(durations);
        renditions.push({
          name: rendition.name, width: rendition.width, height: rendition.height,
          bandwidth: rendition.peakBandwidth, segmentCount: segmentNames.length,
          packagedDurationSeconds: durations.reduce((sum, value) => sum + value, 0),
          playlistKey: renditionKey + "index.m3u8"
        });
      }

      validateAlignedRenditionTimelines(renditionTimelines);
      const masterKey = assetPrefix + "master.m3u8";
      const master = buildMasterPlaylist(renditions);
      allObjects.push({
        key: masterKey,
        bytes: new Uint8Array(Buffer.from(master)),
        contentType: "application/vnd.apple.mpegurl"
      });
      return {
        masterPlaylistKey: masterKey,
        objects: allObjects,
        renditions,
        probe: { durationSeconds: source.durationSeconds, videoCodec: source.videoCodec }
      };
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  };
}
