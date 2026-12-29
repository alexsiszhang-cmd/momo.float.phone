// Exercise the shared chat guard offline, without initializing storage or model providers.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "../lib/chat-engine.ts"), "utf8");
const compiled = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
const engine = {};
vm.runInNewContext(compiled, { exports: engine, require: () => ({ registerKvMigration() {} }) }, { filename: "chat-engine.ts" });

const user = { id: "msg1", role: "user", content: "今天加班了，想抱抱。" };
const reply = { id: "msg2", role: "assistant", content: "等我下班去接你。" };
const capability = { id: "_forced_story_capability_1712345678901", role: "system", content: "隐藏功能说明" };
const retry = { id: "_instruction_retry_1712345678900", role: "system", content: "换个语气" };
function check(name, history, expected, enabled = true) {
    const before = JSON.stringify(history);
    const messages = history.map(({ role, content }) => ({ role, content }));
    const original = messages.slice();
    engine.appendEmptyGenerateGuardMessage(messages, { preventEmptyGenerateRambling: enabled }, history);
    assert.equal(messages.length, history.length + Number(expected), name);
    assert.equal(JSON.stringify(history), before, name);
    assert.deepEqual(messages.slice(0, original.length), original, name);
    if (expected) assert.match(messages.at(-1).content, /继续回复一句自然简短的话/);
}

check("normal private reply", [user, capability], false);
check("plain user message", [user], false);
check("media input", [{ ...user, content: "", mediaType: "image" }, capability], false);
check("instruction retry", [user, retry, capability], false);
check("group instruction retry", [user, retry], false);
check("real empty generation", [user, reply, capability], true);
check("disabled", [user, reply, capability], false, false);
check("no user history", [reply, capability], false);
check("follow-up silence", [user, { id: "_silence_123", role: "system", content: "静默" }, capability], true);
check("retracted input", [user, reply, { ...user, isRetracted: true }, capability], true);
check("tool result", [user, { role: "tool", mediaType: "tool_result" }, capability], false);
check("blacklist", [user, { role: "system", mediaData: { blacklistEvent: "block" } }, capability], false);
check("listening", [user, { role: "system", content: "开始一起听" }, capability], false);
console.log("PASS: empty generation guard (13 cases)");
