// Run with node scripts/check-chat-performance.cjs. Only synthetic browser data.
const { assert, React, act, createRoot, load, mock } = require("./helpers/component-test-env.cjs");

global.fetch = async () => { throw new Error("Network disabled in regression checks"); };

async function checkSettings() {
  await load("lib/kv-db.ts").hydrateKvDb();
  await load("lib/settings-db.ts").hydrateSettingsDb();
  const chat = load("lib/chat-storage.ts");
  await chat.hydrateChatStorage();

  let scans = 0, opens = 0;
  mock("lib/storage-space.ts", {
    scanStorageSpace: async () => {
      scans++;
      return [{ id: "sample", label: "示例图片", bytes: 42, count: 1 }];
    },
  });
  mock("lib/data-management/backup.ts", { formatBytes: n => n + " B" });
  const { PerformanceSettings } = load("components/settings/performance-settings.tsx");
  const host = document.getElementById("root");
  const root = createRoot(host);
  const mount = () => act(async () => {
    root.render(React.createElement(PerformanceSettings, { onOpenData: () => opens++ }));
  });
  const click = el => act(async () => el.dispatchEvent(new window.Event("click", { bubbles: true })));
  const switches = () => [...host.querySelectorAll('[role="switch"]')];
  const enabled = () => switches().map(el => el.getAttribute("aria-checked"));
  const button = name => [...host.querySelectorAll("button")].find(el => el.textContent.includes(name));

  await mount();
  assert.deepEqual(enabled(), ["true", "true"]);
  // Preserve an unrelated update made while the page is open.
  chat.saveChatAppSettings({ ...chat.loadChatAppSettings(), timeAware: false });
  await click(button("表情包输入联想"));
  assert.equal(chat.loadChatAppSettings().stickerSuggestionsEnabled, false);
  assert.deepEqual(enabled(), ["false", "true"]);
  await click(button("聊天全屏特效"));
  await act(async () => root.render(null));
  await mount();
  assert.deepEqual(enabled(), ["false", "false"]);
  for (const el of switches()) await click(el);
  assert.equal(chat.loadChatAppSettings().timeAware, false);
  assert.equal(chat.loadChatAppSettings().chatScreenEffectsEnabled, true);
  assert.equal(chat.loadChatAppSettings().stickerSuggestionsEnabled, true);
  assert.equal(scans, 0);
  await click(button("查看存储占用"));
  assert.equal(scans, 1);
  assert.match(host.textContent, /示例图片/);
  assert.match(host.textContent, /42 B/);
  await click(button("前往数据管理"));
  assert.equal(opens, 1);
  await act(async () => root.unmount());
}

async function checkStickers() {
  const theme = load("lib/theme-storage.ts");
  const rows = Array.from({ length: 130 }, (_, i) => ({
    id: "asset-" + i, type: "image", mimeType: "image/png", dataUrl: "data:image/png,fixture" + i,
  }));
  await theme.writeThemeAssetRecords(rows);
  const open = indexedDB.open;
  let opens = 0;
  indexedDB.open = function(...args) {
    if (args[0] === "ai_phone_theme_db_v1") opens++;
    return open.apply(this, args);
  };
  try {
    const urls = ["https://test.invalid/a", "blob:fixture", "data:image/png,fixture"];
    assert.deepEqual(await theme.getStickerAssetMap(urls), Object.fromEntries(urls.map(u => [u, u])));
    assert.equal(opens, 0);
    const ids = [...rows.map(row => row.id), rows[0].id, "missing", "", ...urls];
    const result = await theme.getStickerAssetMap(ids);
    assert.equal(opens, 1);
    assert.equal(Object.keys(result).length, rows.length + urls.length);
    for (const row of rows) assert.equal(result[row.id], row.dataUrl);
    assert.equal(result.missing, undefined);
  } finally {
    indexedDB.open = open;
  }
}

checkSettings().then(checkStickers).then(() => console.log("Chat performance checks passed"))
  .catch(error => { console.error(error); process.exitCode = 1; });
