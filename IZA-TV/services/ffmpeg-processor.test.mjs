import test from "node:test";
import assert from "node:assert/strict";
import { validateHlsMediaPlaylist, buildHlsMasterPlaylist } from "./ffmpeg-processor.mjs";

test("HLS validator accepts complete playlist with present segments", () => {
  const playlist = "#EXTM3U\n#EXTINF:6.0,\nsegment_00000.ts\n#EXTINF:4.0,\nsegment_00001.ts\n#EXT-X-ENDLIST\n";
  const result = validateHlsMediaPlaylist(playlist, ["index.m3u8", "segment_00000.ts", "segment_00001.ts"]);
  assert.equal(result.segmentCount, 2);
  assert.equal(result.durationSeconds, 10);
});

test("HLS validator rejects missing ENDLIST and absent segments", () => {
  assert.throws(() => validateHlsMediaPlaylist("#EXTM3U\n#EXTINF:6,\na.ts\n", ["a.ts"]), /HLS_PLAYLIST_INCOMPLETE/);
  assert.throws(() => validateHlsMediaPlaylist("#EXTM3U\n#EXTINF:6,\na.ts\n#EXT-X-ENDLIST", []), /HLS_SEGMENT_MISSING/);
});

test("HLS validator rejects path traversal and malformed durations", () => {
  assert.throws(() => validateHlsMediaPlaylist("#EXTM3U\n#EXTINF:6,\n../secret.ts\n#EXT-X-ENDLIST", ["secret.ts"]), /HLS_SEGMENT_PATH_INVALID/);
  assert.throws(() => validateHlsMediaPlaylist("#EXTM3U\n#EXTINF:NaN,\na.ts\n#EXT-X-ENDLIST", ["a.ts"]), /HLS_SEGMENT_DURATION_INVALID/);
});


test("adaptive master playlist lists ordered rendition variants with codecs and bandwidth", () => {
  const master = buildHlsMasterPlaylist([
    { name: "360p", width: 640, height: 360, bandwidth: 1000000 },
    { name: "720p", width: 1280, height: 720, bandwidth: 3000000 },
    { name: "1080p", width: 1920, height: 1080, bandwidth: 6000000 }
  ]);
  assert.match(master, /RESOLUTION=640x360/);
  assert.match(master, /RESOLUTION=1280x720/);
  assert.match(master, /RESOLUTION=1920x1080/);
  assert.match(master, /CODECS="avc1\.4d401f,mp4a\.40\.2"/);
  assert.match(master, /1080p\/index\.m3u8/);
});

test("adaptive master playlist rejects duplicate or invalid rendition definitions", () => {
  assert.throws(() => buildHlsMasterPlaylist([]), /HLS_RENDITIONS_REQUIRED/);
  assert.throws(() => buildHlsMasterPlaylist([
    { name: "720p", width: 1280, height: 720, bandwidth: 3000000 },
    { name: "720p", width: 1280, height: 720, bandwidth: 3000000 }
  ]), /HLS_RENDITION_INVALID/);
});
