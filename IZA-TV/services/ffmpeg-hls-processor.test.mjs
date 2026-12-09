import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { runMediaTool, createFfmpegHlsProcessor, buildRenditionLadder, buildMasterPlaylist } from "./ffmpeg-hls-processor.mjs";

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
  assert.match(playlist, /360p\\/index\\.m3u8/);
  assert.match(playlist, /720p\\/index\\.m3u8/);
  assert.match(playlist, /1080p\\/index\\.m3u8/);
});

test("adaptive master playlist rejects missing or malformed rendition metadata", () => {
  assert.throws(() => buildMasterPlaylist([]), /RENDITIONS_REQUIRED/);
  assert.throws(() => buildMasterPlaylist([{ name: "../escape", width: 640, height: 360, peakBandwidth: 900000 }]),
    /RENDITION_METADATA_INVALID/);
});
