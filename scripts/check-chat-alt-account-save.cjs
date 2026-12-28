// Exercise the real switcher portal and account storage, without sending a message.
const { assert, load, React, createRoot, act, props, tick } = require("./helpers/component-test-env.cjs");

async function main() {
    await load("lib/kv-db.ts").hydrateKvDb();
    const { saveUserIdentities } = load("lib/settings-storage.ts");
    const { ChatScopeSwitcher } = load("components/chat/chat-scope-switcher.tsx");
    const { loadChatScope } = load("lib/chat-scope-storage.ts");
    const { loadChatAltAccounts, addChatAltAccountFriend } = load("lib/chat-alt-account-storage.ts");
    const root = createRoot(document.getElementById("root"));
    const button = text => Array.from(document.querySelectorAll("button")).find(el => el.textContent.includes(text));
    const click = el => act(async () => { el.click(); await tick(); });
    const change = (selector, value) => act(async () => {
        props(document.querySelector(selector)).onChange({ target: { value } });
    });
    const submit = () => act(async () => {
        document.querySelector("form").dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
        await tick();
    });
    const trigger = () => document.querySelector('[aria-label="切换身份和世界观"]');
    await act(async () => root.render(React.createElement(ChatScopeSwitcher)));
    await click(trigger());
    await click(button("选择小号聊天"));
    await click(button("创建小号"));
    const save = () => button("保存并切换");
    assert.ok(save().closest(".modal-header"), "save is in the fixed header");
    assert.ok(!save().closest(".modal-body, .menu-group"), "no clipped or scrollable ancestor");
    assert.ok(document.querySelector(".modal-body textarea"));
    assert.ok(document.querySelector('[role="status"]').textContent.includes("用户身份"));
    assert.ok(save().disabled);
    await click(button("取消"));
    await act(async () => saveUserIdentities([{id: "one", name: "甲"}, {id: "two", name: "乙"}]));
    await click(button("创建小号"));
    await change("input[required]", "   ");
    assert.ok(save().disabled);
    await submit();
    assert.equal(loadChatAltAccounts().length, 0);
    await change("input[required]", "小林");
    await change("form input:not([required])", "https://example.invalid/avatar.png");
    await change("textarea", "测试签名");
    assert.ok(!save().disabled);
    await submit();
    const [created] = loadChatAltAccounts();
    assert.equal(created.avatarUrl, "https://example.invalid/avatar.png");
    assert.equal(created.signature, "测试签名");
    assert.equal(loadChatScope().chatAccountId, created.id);
    await click(document.querySelector(".modal-header button"));
    await click(trigger());
    assert.ok(button("选择小号聊天").textContent.includes("小林"));
    await click(button("选择小号聊天"));
    await click(button("编辑"));
    await change("select", "two");
    await change("input[required]", "新网名");
    await act(async () => addChatAltAccountFriend(created.id, "friend"));
    await submit();
    const accounts = loadChatAltAccounts();
    assert.equal(accounts.length, 1);
    assert.equal(accounts[0].nickname, "新网名");
    assert.deepEqual(accounts[0].friendCharacterIds, ["friend"]);
    assert.equal(loadChatScope().chatAccountId, created.id);
    assert.equal(loadChatScope().userIdentityId, "two");
    await act(async () => root.unmount());
    console.log("Chat alt account save: header, validation, create, reopen, edit and switch passed.");
}
main().then(() => process.exit(0)).catch(error => { console.error(error); process.exit(1); });
