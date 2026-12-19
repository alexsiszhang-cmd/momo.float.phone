// Focused regressions for account nicknames, shared memory and message indexing.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");
const root = path.resolve(__dirname, "..");
const empty = () => [];
const fallback = new Proxy({}, { get: () => empty });
function load(file, dependencies = {}, browser) {
    const module = { exports: {} };
    const source = ts.transpileModule(fs.readFileSync(path.join(root, file), "utf8"), {
        compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
    }).outputText;
    vm.runInNewContext(source, {
        module, exports: module.exports,
        require: name => dependencies[name] || fallback,
        window: browser, console, setTimeout, clearTimeout,
        CustomEvent: class CustomEvent { constructor(type, init) { this.type = type; this.detail = init?.detail; } },
    }, { filename: file });
    return module.exports;
}

async function main() {
    const kv = new Map();
    const accounts = load("lib/chat-alt-account-storage.ts", {
        "./kv-db": { kvGet: key => kv.get(key), kvSet: (key, value) => kv.set(key, value), registerKvMigration() {} },
    }, { dispatchEvent() {} });
    const account = accounts.createChatAltAccount({ userIdentityId: "main-persona", nickname: "小林", gender: "", age: "", signature: "摄影师" });
    accounts.updateChatAltAccount(account.id, { nickname: "更新昵称" });
    assert.equal(accounts.findChatAltAccount(account.id).nickname, "更新昵称");
    accounts.updateChatAltAccount(account.id, { nickname: "小林" });
    accounts.deleteChatAltAccount(account.id);
    assert.ok(accounts.findChatAltAccount(account.id).deletedAt);
    // Deleted identities remain resolvable for historical memory.
    kv.set("ai_phone_chat_alt_accounts_v1", JSON.stringify([{ ...accounts.findChatAltAccount(account.id), id: "alt" }]));
    const identity = accounts.resolveChatAltAccountIdentity("alt");
    assert.equal(identity.name, "小林");
    assert.equal(identity.bio, "摄影师");
    assert.equal(identity.customSettings, "");
    assert.ok(!JSON.stringify(identity).includes("主号"));

    const sessions = [{ id: "main-chat", contactId: "char" }, { id: "alt-chat", contactId: "char", chatAccountId: "alt" }];
    const keys = load("lib/native-timeline-key.ts");
    const sourceDeletions = load("lib/memory-source-deletions.ts", { "./native-timeline-key": keys,
        "./kv-db": { kvGet: key => kv.get(key) ?? null, registerDynamicPrefix() {} } });
    const records = load("lib/short-term-memory-records.ts", { "./native-timeline-key": keys,
        "./memory-source-deletions": sourceDeletions,
        "./kv-db": { kvGet: key => kv.get(key), kvSet: (key, value) => kv.set(key, value), registerDynamicPrefix() {} } }, { dispatchEvent() {} });
    const messages = [
        { id: "a", sessionId: "main-chat", role: "user", content: "主号的约定", createdAt: "2026-01-01" },
        { id: "b", sessionId: "alt-chat", role: "user", content: "小林的约定", createdAt: "2026-01-02" },
        { id: "c", sessionId: "alt-chat", role: "user", senderName: "旧昵称", content: "改名前的约定", createdAt: "2026-01-03" },
    ];
    const memoryConfig = { shortTermTokenBudget: 10000, shortTermAllowedSources: { chat: true } };
    const assembler = load("lib/short-term-assembler.ts", {
        "./memory-speaker": { speakerLookup: () => () => (_id, original) => original },
        "./memory-calendar": { recallCalendar: () => "" },
        "./memory-source-deletions": sourceDeletions,
        "./native-timeline-key": keys,
        "./short-term-memory-records": records,
        "./chat-storage": {
            loadChatSessions: () => sessions,
            loadChatMessages: id => messages.filter(message => message.sessionId === id),
            isSystemInstructionMessage: () => false,
            isReadingDiscussMessage: () => false,
        },
        "./character-storage": { loadCharacters: () => [{ id: "char", name: "角色" }] },
        "./settings-storage": { resolveUserIdentity: () => ({ name: "简初" }) },
        "./chat-scope-storage": { resolveChatAccountUserIdentity: id => id ? identity : { name: "简初" } },
        "./prompt-sanitizer": load("lib/prompt-sanitizer.ts", { "./state-value-parser": load("lib/state-value-parser.ts") }),
        "./prompt-time": { resolvePromptTimeAware: () => false, formatPromptEventLabel: label => `[${label}]` },
        "./kv-db": { kvGet: key => kv.get(key), registerDynamicPrefix() {} },
        "./facing-storage": { loadFacingSettings: () => ({ characters: {} }), loadFacingMeetings: () => [] },
        "./memory-storage": { loadMemoryConfig: () => memoryConfig },
        "./token-counter": { estimateTokens: text => text.length },
    }, { dispatchEvent() {} });
    const timeline = assembler.loadNativeTimeline("char");
    assert.equal(timeline.length, 3);
    assert.match(timeline[0].content, /简初: 主号的约定/);
    assert.match(timeline[1].content, /小林: 小林的约定/);
    assert.match(timeline[2].content, /旧昵称: 改名前的约定/);
    assert.equal(timeline[1].chatAccountId, "alt");
    assert.equal(assembler.loadNativeTimeline("char", { chatAccountId: null }).length, 1);
    assert.equal(assembler.loadNativeTimeline("char", { excludeChatSessionId: "alt-chat" }).length, 1);
    kv.set("ai_phone_hidden_short_term_memory:char", JSON.stringify(["chat:direct::::a"]));
    assert.equal(assembler.loadNativeTimeline("char").length, 2, "Legacy hidden memory must stay hidden");
    kv.delete("ai_phone_hidden_short_term_memory:char");
    for (let i = 0; i < 350; i++) messages.push({ ...messages[1], id: `bulk-${i}` });
    let yielded = false;
    setTimeout(() => { yielded = true; }, 0);
    const asyncTimeline = await assembler.loadNativeTimelineAsync("char");
    assert.ok(yielded, "Large timelines must release the event loop");
    assert.equal(JSON.stringify(asyncTimeline), JSON.stringify(assembler.loadNativeTimeline("char")));
    // Normal online private chat excludes its own session from the native timeline.
    const { isWorldBookEntryActivated } = load("lib/llm-prompt-assembler.ts");
    const { retrieveMemoriesForPrompt } = load("lib/memory-service.ts", {
        "./memory-storage": { loadMemoryEntriesByType: async () => [{ content: "加班后喜欢听安慰" }] },
        "./token-counter": { estimateTokens: text => text.length },
    });
    const latest = { ...messages[0], id: "latest", content: "今天加班了，想抱抱。", createdAt: "2026-01-04" };
    const online = (history, events = []) => assembler.prepareShortTermContext("char", "chat", {
        history, timeline: events, excludeChatSessionId: "main-chat",
    });
    const current = online([latest]);
    assert.ok(isWorldBookEntryActivated({ key: "抱抱" }, current.wbActivationContext));
    assert.equal((await retrieveMemoriesForPrompt("char", current.wbActivationContext, { longTermTokenBudget: 1000 })).length, 1);
    assert.equal(current.truncatedHistory.length, 1);
    assert.equal(current.unifiedRecentItems.filter(item => item.kind === "history").length, 1);
    assert.ok(!current.unifiedRecentItems.some(item => item.kind === "event" && item.text.includes("抱抱")));
    const mixed = online([messages[0], latest], timeline).wbActivationContext;
    assert.equal(mixed.split("主号的约定").length - 1, 1, "A duplicate timeline entry must not count twice");
    assert.match(mixed, /小林的约定/);
    assert.match(mixed, /抱抱/);
    const future = Array.from({ length: 10 }, (_, i) => ({
        id: "future-" + i, sourceApp: "story", timestamp: "2030-01-" + (10 + i), content: "事件" + i,
    }));
    const withFuture = online([latest], future).wbActivationContext;
    assert.equal(withFuture.split("\n").length, 10);
    assert.match(withFuture, /抱抱/);
    memoryConfig.shortTermAllowedSources.chat = false;
    assert.equal(online([latest]).wbActivationContext, "");
    memoryConfig.shortTermAllowedSources.chat = true;
    const reply = { ...latest, id: "reply", role: "assistant", content: "等你回家[内心]隐藏文字[/内心]" };
    assert.equal(online([reply]).wbActivationContext, "等你回家");
    const prior = Array.from({ length: 10 }, (_, i) => ({
        ...latest, id: "prior-" + i, createdAt: "2025-12-" + (10 + i), content: "prior-" + i,
    }));
    const recent = online([...prior, latest,
        { ...latest, id: "hidden", content: "撤回内容", isRetracted: true },
        { ...latest, id: "tool", content: "内部通知", mediaType: "tool_notice" },
    ]).wbActivationContext;
    assert.doesNotMatch(recent, /撤回内容|内部通知|prior-0/);
    assert.match(recent, /prior-1/);
    assert.match(recent, /抱抱/);
    for (const appId of ["story", "chat"]) {
        const separate = assembler.prepareShortTermContext("char", appId, { timeline: [], history: [latest], includeDirectChatEntries: appId === "chat" });
        assert.equal(separate.wbActivationContext, "", "Story and offline activation remain unchanged");
    }

    const prepared = assembler.prepareShortTermContext("char", "chat", { timeline, history: [], excludeChatSessionId: "main-chat" });
    assert.ok(prepared.recentBlocks.some(block => block.content.includes("小林的约定")));
    const mainEntry = timeline.find(entry => entry.id === "a");
    records.hideNativeTimelineEntries("char", [mainEntry]);
    const deletedContext = assembler.prepareShortTermContext("char", "chat", { timeline, history: messages.filter(message => message.sessionId === "main-chat") });
    assert.doesNotMatch(deletedContext.wbActivationContext, /主号的约定/);
    assert.equal(deletedContext.truncatedHistory.length, 0, "Deleted current-chat memory must not leak through direct history");
    assert.ok(!deletedContext.recentBlocks.some(block => block.content.includes("主号的约定")), "Even an already assembled timeline must recheck deletions");
    assert.equal(messages.find(message => message.id === "a").content, "主号的约定", "Original chat is preserved");
    records.restoreNativeTimelineEntries("char", [mainEntry]);
    assert.equal(assembler.prepareShortTermContext("char", "chat", { history: [messages[0]] }).truncatedHistory.length, 1);
    records.importShortMemories("char", [{ id: "supplement", sourceApp: "story", sourceDetail: "story", timestamp: "2025-01-01T00:00:00Z", content: "旧剧情补充" }]);
    assert.ok(assembler.prepareShortTermContext("char", "story", {}).recentBlocks.some(block => block.content.includes("旧剧情补充")));
    assert.ok(!assembler.prepareShortTermContext("char", "story", { afterTimestamp: "2026-01-01T00:00:00Z" }).recentBlocks.some(block => block.content.includes("旧剧情补充")), "Branch date isolation also applies to manual memory");

    const groupEntry = { id: "group-old", sourceApp: "chat", sourceDetail: "group", groupSessionId: "group-session", timestamp: "2026-01-02T00:00:00Z", content: "群聊旧记录补充", memoryRawContent: "群聊旧记录补充" };
    records.importShortMemories("char", [groupEntry]);
    const groupOptions = { excludeGroupSessionId: "group-session", timelines: new Map([["char", []]]) };
    assert.ok(assembler.prepareGroupShortTermContext(["char"], [], groupOptions).unifiedRecentItems.some(item => item.kind === "event" && item.text.includes("群聊旧记录补充")), "Imported missing current-group records participate in memory");
    const groupHistory = [{ id: "group-old", sessionId: "group-session", role: "user", content: "群聊旧记录补充", createdAt: groupEntry.timestamp }];
    const deduplicatedGroup = assembler.prepareGroupShortTermContext(["char"], groupHistory, groupOptions);
    assert.ok(!deduplicatedGroup.unifiedRecentItems.some(item => item.kind === "event" && item.text.includes("群聊旧记录补充")), "Current-group history and imported memory must not duplicate");
    assert.equal(deduplicatedGroup.truncatedHistory.length, 1);
    records.hideNativeTimelineEntries("char", [groupEntry]);
    const deletedGroup = assembler.prepareGroupShortTermContext(["char"], groupHistory, groupOptions);
    assert.equal(deletedGroup.truncatedHistory.length, 0, "Deleted shared memory cannot leak through current-group history");
    assert.ok(!deletedGroup.unifiedRecentItems.some(item => item.kind === "event" && item.text.includes("群聊旧记录补充")));
    assert.equal(groupHistory.length, 1, "Deleting memory does not delete visible group chat");

    const storage = load("lib/chat-storage.ts", {
        "./chat-scope-storage": { loadChatScope: () => ({ chatAccountId: null }), resolveChatAccountUserIdentity: () => ({ name: "简初" }) },
        "./chat-plugin-hooks": { runChatPluginTransformSync: (_event, payload) => payload, emitChatPluginEvent() {} },
    }, undefined);
    // No browser prevents database side effects; mutations still exercise the real cache.
    const first = storage.pushChatMessage({ sessionId: "one", role: "user", content: "original" });
    storage.pushChatMessage({ sessionId: "two", role: "user", content: "other" });
    assert.equal(storage.loadChatMessages("one").length, 1);
    storage.editChatMessage(first.id, "edited");
    assert.equal(storage.loadChatMessages("one")[0].content, "edited");
    storage.pushChatMessage({ sessionId: "one", role: "user", content: "next" });
    assert.equal(storage.loadChatMessages("one").length, 2);
    storage.clearChatSessionMessages("one");
    assert.equal(storage.loadChatMessages("one").length, 0);
    assert.equal(storage.loadChatMessages("two").length, 1);
    console.log("✅ 身份昵称、跨身份记忆、异步让出与会话索引回归通过");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
