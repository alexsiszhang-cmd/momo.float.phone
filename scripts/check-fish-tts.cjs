// Synthetic end-to-end check. No network, real voice IDs or API credentials.
const { assert, load, mock } = require("./helpers/component-test-env.cjs");
mock("lib/settings-storage.ts", {});
const { POST } = load("app/api/voice/synthesize/route.ts");
const { synthesizeSpeech } = load("lib/tts-service.ts");
const calls = [];
let reply;
global.fetch = async (url, init) => {
  if (url === "/api/voice/synthesize") return POST({ json: async () => JSON.parse(init.body) });
  assert.equal(url, "https://api.fish.audio/v1/tts");
  calls.push({ model: init.headers.model, body: JSON.parse(init.body) });
  return reply();
};
function speak(model, defaultVoice = "fixture-voice") {
  return synthesizeSpeech("你好", { provider: "FishAudio", model, defaultVoice, apiKey: "fixture-key", speechSpeed: 1.2 });
}
async function main() {
  reply = () => new Response(new Uint8Array([73, 68, 51]), { headers: { "Content-Type": "audio/mpeg" } });
  for (const model of ["s3-pro-free", " S3-PRO-FREE ", "s2.1-pro-free", "s3-pro"]) {
    const blob = await speak(model);
    assert.equal(blob.type, "audio/mpeg");
    assert.equal(blob.size, 3);
    assert.deepEqual(calls.at(-1), { model: model === "s3-pro" ? model : "s3-pro-free",
      body: { text: "你好", reference_id: "fixture-voice", format: "mp3" } });
  }
  await speak("s2.1-pro");
  assert.equal(calls.at(-1).model, "s2.1-pro");
  assert.equal(calls.at(-1).body.latency, "normal");
  await assert.rejects(speak("s3-pro-free", "s3-pro-free"), /音色 ID/);
  assert.equal(calls.length, 5);
  for (const [status, pattern] of [[401,/Key/], [403,/权限/], [422,/音色/], [429,/限制/], [500,/稍后/], [200,/音频/]]) {
    const before = calls.length;
    reply = () => Response.json({ message: "fixture-key" }, { status });
    await assert.rejects(speak("s3-pro-free"), error => {
      assert.match(error.message, pattern);
      assert.match(error.message, new RegExp("HTTP " + status));
      assert.doesNotMatch(error.message, /fixture-key/);
      return true;
    });
    assert.equal(calls.length, before + 1, "no retry or paid fallback");
    assert.equal(calls.at(-1).model, "s3-pro-free");
  }
  reply = () => new Response(null);
  await assert.rejects(speak("s3-pro-free"), /未返回音频/);
  console.log("PASS Fish TTS client + route: S3, S2.1, free tier, invalid ID, HTTP errors, invalid audio, no paid retries");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
