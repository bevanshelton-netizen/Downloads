import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { runMediaTool, createFfmpegHlsProcessor, buildRenditionLadder, buildMasterPlaylist, validateAlignedRenditionTimelines } from "./ffmpeg-hls-processor.mjs";

function fakeSpawn({ stdout = "", stderr = "", code = 0, hold = false } = {}) {
  const calls = [];
  const spawn = (executable, args, options) => {
    calls.push({ executable, args, options });
    const child = new EventEmitter();
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.kill = signal => { child.killed = signal; return true; };
    queueMicrotask(() => {
      if (stdout) child.stdout.end(stdout); else child.stdout.end();
      if (stderr) child.stderr.end(stderr); else child.stderr.end();
      if (!hold) child.emit("close", code, null);
    });
    return child;
  };
  return { spawn, calls };
}

test("media tool uses argv without a shell and captures bounded output", async () => {
  const fake = fakeSpawn({ stdout: "ok" });
  const result = await runMediaTool("/usr/bin/ffmpeg", ["-i", "input file.mp4"], { spawnImpl: fake.spawn });
  assert.equal(result.stdout.toString(), "ok");
  assert.equal(fake.calls[0].options.shell, false);
  assert.deepEqual(fake.calls[0].args, ["-i", "input file.mp4"]);
});

test("media tool rejects invalid arguments and failed processes", async () => {
  assert.throws(() => runMediaTool("ffmpeg", ["bad\0arg"]), /ARGUMENTS_INVALID/);
  const failed = fakeSpawn({ code: 1, stderr: "bad input" });
  await assert.rejects(runMediaTool("ffmpeg", ["-version"], { spawnImpl: failed.spawn }), /MEDIA_TOOL_EXIT_1/);
});

test("media tool rejects output overflow", async () => {
  const fake = fakeSpawn({ stdout: "x".repeat(2048) });
  await assert.rejects(
    runMediaTool("ffmpeg", ["-version"], { spawnImpl: fake.spawn, maxOutputBytes: 1024 }),
    /OUTPUT_LIMIT_EXCEEDED/
  );
});

test("media tool respects an already-aborted signal", async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(runMediaTool("ffmpeg", [], { signal: controller.signal }), /MEDIA_TOOL_ABORTED/);
});

test("processor requires IZA-TV tenant scope and bounded video bytes", async () => {
  const processor = createFfmpegHlsProcessor({ spawnImpl: fakeSpawn().spawn });
  await assert.rejects(processor({
    bytes: new Uint8Array([1]), payload: { tenantId: "other", assetId: "asset" },
    scope: { tenantId: "tenant", assetId: "asset", brandId: "iza-tv" }
  }), /SCOPE_MISMATCH/);
  await assert.rejects(processor({
    bytes: new Uint8Array(), payload: { tenantId: "tenant", assetId: "asset" },
    scope: { tenantId: "tenant", assetId: "asset", brandId: "iza-tv" }
  }), /SIZE_INVALID/);
});

test("processor requires an absolute private temporary root", () => {
  assert.throws(() => createFfmpegHlsProcessor({ tempRoot: "relative/path" }), /ABSOLUTE/);
});

test("real child process execution captures output without a shell", async () => {
  const result = await runMediaTool(process.execPath, ["-e", "process.stdout.write('child-ok')"]);
  assert.equal(result.stdout.toString(), "child-ok");
});

test("real child process is killed when the execution deadline expires", async () => {
  await assert.rejects(
    runMediaTool(process.execPath, ["-e", "setTimeout(() => {}, 10000)"], { timeoutMs: 1000 }),
    /MEDIA_TOOL_TIMEOUT/
  );
});


test("adaptive ladder emits only source-supported renditions without upscaling", () => {
  assert.deepEqual(buildRenditionLadder({ width: 1920, height: 1080 }).map(item =>
    [item.name, item.width, item.height]), [
    ["360p", 640, 360], ["720p", 1280, 720], ["1080p", 1920, 1080]
  ]);
  assert.deepEqual(buildRenditionLadder({ width: 1280, height: 720 }).map(item =>
    [item.name, item.width, item.height]), [
    ["360p", 640, 360], ["720p", 1280, 720]
  ]);
  assert.deepEqual(buildRenditionLadder({ width: 640, height: 480 }).map(item =>
    [item.name, item.width, item.height]), [["360p", 480, 360]]);
  assert.deepEqual(buildRenditionLadder({ width: 720, height: 1280 }).map(item =>
    [item.name, item.width, item.height]), [
    ["360p", 202, 360], ["720p", 404, 720], ["1080p", 606, 1080]
  ]);
});

test("adaptive master playlist carries each rendition's measured geometry and bandwidth", () => {
  const ladder = buildRenditionLadder({ width: 1920, height: 1080 });
  const playlist = buildMasterPlaylist(ladder);
  assert.match(playlist, /BANDWIDTH=952000,RESOLUTION=640x360/);
  assert.match(playlist, /BANDWIDTH=2803000,RESOLUTION=1280x720/);
  assert.match(playlist, /BANDWIDTH=5542000,RESOLUTION=1920x1080/);
  assert.match(playlist, /360p\/index\.m3u8/);
  assert.match(playlist, /720p\/index\.m3u8/);
  assert.match(playlist, /1080p\/index\.m3u8/);
});

test("adaptive master playlist rejects missing or malformed rendition metadata", () => {
  assert.throws(() => buildMasterPlaylist([]), /RENDITIONS_REQUIRED/);
  assert.throws(() => buildMasterPlaylist([{ name: "../escape", width: 640, height: 360, peakBandwidth: 900000 }]),
    /RENDITION_METADATA_INVALID/);
});


test("processor packages every supported rendition and a complete private object graph", async () => {
  const ffmpegCalls = [];
  const spawnImpl = (executable, args, options) => {
    const child = new EventEmitter();
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.kill = () => true;
    queueMicrotask(async () => {
      if (executable === "ffprobe-test") {
        child.stdout.end(JSON.stringify({
          format: { duration: "12" },
          streams: [{ codec_type: "video", codec_name: "h264", width: 1920, height: 1080 }]
        }));
      } else {
        ffmpegCalls.push(args);
        const pattern = args[args.indexOf("-hls_segment_filename") + 1];
        const playlistPath = args.at(-1);
        const segmentName = pattern.split("/").at(-1).replace("%05d", "00000");
        await writeFile(pattern.replace("%05d", "00000"), Buffer.from("segment-data"));
        await writeFile(playlistPath,
          "#EXTM3U\n#EXTINF:6.0,\n" + segmentName + "\n#EXT-X-ENDLIST\n");
        child.stdout.end();
      }
      child.stderr.end();
      child.emit("close", 0, null);
    });
    return child;
  };
  const processor = createFfmpegHlsProcessor({
    ffmpegPath: "ffmpeg-test", ffprobePath: "ffprobe-test", spawnImpl
  });
  const result = await processor({
    bytes: new Uint8Array([1, 2, 3]),
    payload: { tenantId: "tenant-a", assetId: "asset-a" },
    scope: { tenantId: "tenant-a", assetId: "asset-a", brandId: "iza-tv" }
  });
  assert.equal(ffmpegCalls.length, 3);
  assert.ok(ffmpegCalls.every(args =>
    args.includes("-force_key_frames") && args.includes("expr:gte(t,n_forced*6)") &&
    args.includes("-sc_threshold") && args.includes("0")));
  assert.deepEqual(result.renditions.map(item => item.name), ["360p", "720p", "1080p"]);
  assert.equal(result.objects.length, 7);
  assert.ok(result.objects.some(item => item.key.endsWith("/master.m3u8")));
  assert.ok(result.objects.some(item => item.key.includes("/360p/segment00000.ts")));
  assert.ok(result.objects.some(item => item.key.includes("/720p/segment00000.ts")));
  assert.ok(result.objects.some(item => item.key.includes("/1080p/segment00000.ts")));
  const master = result.objects.find(item => item.key.endsWith("/master.m3u8"));
  assert.match(Buffer.from(master.bytes).toString("utf8"), /BANDWIDTH=5542000,RESOLUTION=1920x1080/);
});


test("adaptive renditions must have aligned segment counts and boundaries", () => {
  assert.equal(validateAlignedRenditionTimelines([[6, 6, 2], [6.1, 5.95, 1.95]]), true);
  assert.throws(() => validateAlignedRenditionTimelines([[6, 6], [6]]),
    /RENDITION_ALIGNMENT_FAILED/);
  assert.throws(() => validateAlignedRenditionTimelines([[6, 6], [6, 5.5]]),
    /RENDITION_ALIGNMENT_FAILED/);
  assert.throws(() => validateAlignedRenditionTimelines([[6], [0]]),
    /RENDITION_TIMELINE_INVALID/);
});


const realMediaToolsAvailable =
  spawnSync("ffmpeg", ["-version"], { stdio: "ignore" }).status === 0 &&
  spawnSync("ffprobe", ["-version"], { stdio: "ignore" }).status === 0;

test("real FFmpeg and FFprobe produce aligned adaptive HLS variants from a generated fixture",
  { skip: !realMediaToolsAvailable }, async () => {
    const workspace = await mkdtemp(join(tmpdir(), "iza-tv-ffmpeg-integration-"));
    try {
      const sourcePath = join(workspace, "synthetic-source.mp4");
      await runMediaTool("ffmpeg", [
        "-nostdin", "-hide_banner", "-loglevel", "error",
        "-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=25",
        "-f", "lavfi", "-i", "sine=frequency=1000:sample_rate=48000",
        "-t", "8", "-c:v", "libx264", "-preset", "ultrafast",
        "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest",
        "-movflags", "+faststart", sourcePath
      ], { timeoutMs: 120000 });

      const bytes = new Uint8Array(await readFile(sourcePath));
      const processor = createFfmpegHlsProcessor({ timeoutMs: 120000 });
      const result = await processor({
        bytes,
        payload: { tenantId: "ci-tenant", assetId: "ci-asset" },
        scope: { tenantId: "ci-tenant", assetId: "ci-asset", brandId: "iza-tv" }
      });

      assert.deepEqual(result.renditions.map(item => item.name), ["360p", "720p"]);
      assert.equal(result.renditions.length, 2);
      for (const rendition of result.renditions) {
        const playlist = result.objects.find(item => item.key === rendition.playlistKey);
        assert.ok(playlist);
        const playlistText = Buffer.from(playlist.bytes).toString("utf8");
        assert.ok(playlistText.includes("#EXT-X-ENDLIST"));
        assert.equal([...playlistText.matchAll(/#EXTINF:([0-9.]+),/g)].length, rendition.segmentCount);
        assert.ok(rendition.packagedDurationSeconds > 0);
      }
      const master = result.objects.find(item => item.key === result.masterPlaylistKey);
      const masterText = Buffer.from(master.bytes).toString("utf8");
      assert.match(masterText, /RESOLUTION=640x360/);
      assert.match(masterText, /RESOLUTION=1280x720/);
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  });
