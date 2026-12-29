// Uses fake IndexedDB. No live chat, push or image requests.
const { assert, load } = require("./helpers/component-test-env.cjs");

async function main() {
    global.fetch = async () => { throw new Error("Unexpected network request"); };
    await load("lib/kv-db.ts").hydrateKvDb();
    await load("lib/settings-db.ts").hydrateSettingsDb();
    const chat = load("lib/chat-storage.ts");
    await chat.hydrateChatStorage();
    const a = chat.createOrGetSession("a");
    const b = chat.createOrGetSession("b");
    const last = session => chat.getLastVisibleSessionMessage(session.id);
    const add = (session, content) => chat.pushChatMessage({ sessionId: session.id, role: "assistant", content });
    assert.equal(last(a), null);
    const first = add(a, "first");
    const other = add(b, "other");
    const second = add(a, "second");
    assert.equal(last(a).id, second.id);
    chat.editChatMessage(second.id, "");
    assert.equal(last(a).id, first.id);
    chat.editChatMessage(second.id, "edited");
    assert.equal(last(a).content, "edited");
    chat.updateChatMessage(second.id, { mediaType: "tool_result" });
    assert.equal(last(a).id, first.id);
    chat.updateChatMessage(second.id, { mediaType: undefined });
    chat.retractChatMessage(second.id);
    assert.equal(last(a).isRetracted, true);
    chat.upsertImportedChatMessage({ ...first, id: "older", order: -1 });
    assert.equal(last(a).id, second.id);
    assert.deepEqual(chat.loadChatMessages(a.id, 2).map(m => m.id), [first.id, second.id]);
    chat.deleteChatMessage(second.id);
    assert.equal(last(a).id, first.id);
    const parts = chat.replaceMessageWithParts(first.id, [{ content: "left" }, { content: "right" }]);
    assert.equal(last(a).id, parts[1].id);
    assert.deepEqual(chat.loadChatMessages(a.id, 2).map(item => item.content), ["left", "right"]);
    chat.clearChatSessionMessages(a.id);
    assert.equal(last(a), null);
    assert.equal(last(b).id, other.id);

    const bridge = load("lib/reality-bridge/storage.ts");
    bridge.saveScreenChatSettings({ characterId: "a", enabled: true });
    const sync = load("lib/push-bridge-sync.ts");
    const delays = [];
    const original = window.setTimeout;
    try {
        window.setTimeout = (_, ms) => delays.push(ms);
        sync.installBridgeServerSync();
        sync.installBridgeServerSync();
        const emit = (name, detail) => window.dispatchEvent(new CustomEvent(name, { detail }));
        emit(chat.CHAT_MESSAGE_PUSHED_EVENT, { message: other });
        emit("chat-messages-updated", { sessionId: b.id });
        assert.deepEqual(delays, [15000]);
        emit(chat.CHAT_MESSAGE_PUSHED_EVENT, { message: first });
        emit(chat.CHAT_MESSAGES_DELETED_EVENT, { messages: [first, other] });
        emit("chat-messages-updated", {});
        assert.deepEqual(delays, [15000, 3000, 3000, 3000]);
    } finally {
        window.setTimeout = original;
    }
    console.log("PASS Incremental session previews, edits, split, import, delete and scoped bridge updates.");
}
main().then(() => process.exit(0)).catch(error => { console.error(error); process.exit(1); });
