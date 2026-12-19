// No model calls. Actual story/extension stores backed by isolated test storage.
const { load, assert, React, act, createRoot, mock, tick } = require("./helpers/component-test-env.cjs");
global.fetch = async () => {
  throw Error("unexpected network");
};
mock("lib/llm-prompt-assembler.ts", { formatChatTimestamp: String });
async function run() {
  const a = load("lib/runtime-activity.ts"),
    f = load("lib/floating-extensions.ts");
  const app = { kind: "app", id: "demo", name: "Demo", permissions: ["activity.read", "ui.floating"] };
  const plugin = { ...app, kind: "plugin" };
  assert.throws(() => f.activityFor(app));
  assert.throws(() => f.showWidget(app, { label: "a" }));
  const off = f.registerPluginWidget(plugin, { label: "b" });
  assert(!f.widgetFor(plugin));
  f.setPreferences(app, { enabled: true, auto: true });
  f.showWidget(app, { label: "a", icon: "https://test.invalid/bad" });
  assert.equal(f.widgetFor(app).icon, undefined);
  assert(!f.widgetFor(plugin));
  assert(f.permittedPage(f.preferences(app), "desktop"));
  assert(!f.permittedPage(f.preferences(app), "story"));
  f.setPreferences(app, { scope: "selected", pages: ["story"], activity: true });
  assert(f.permittedPage(f.preferences(app), "story"));
  assert(!f.permittedPage(f.preferences(app), "chat"));
  let events = [];
  const unwatch = f.observeActivity(app, (v) => events.push(v));
  a.setForeground("custom_app:private-name");
  const ac = new AbortController();
  const stop = a.startActivity("story", ac.signal);
  const finish = a.startActivity("chat");
  assert.equal(f.activityFor(app).running.length, 2);
  ac.abort();
  stop();
  assert.equal(f.activityFor(app).last.phase, "stopped");
  assert.equal(f.activityFor(app).running.length, 1);
  finish();
  a.startActivity("image")("failed");
  assert.deepEqual(
    events.map((v) => v.last?.phase),
    [undefined, "started", "started", "stopped", "completed", "started", "failed"],
  );
  assert(!JSON.stringify(events).includes("private-name"));
  f.setPreferences(app, { activity: false });
  a.startActivity("story")();
  assert.equal(events.length, 7);
  unwatch();
  assert.throws(() => f.activityFor(app));
  f.setPreferences(plugin, { enabled: true });
  assert.equal(f.widgetFor(plugin).label, "b");
  off();
  assert(!f.widgetFor(plugin));
  f.hideWidget(app);
  assert(!f.widgetFor(app));
  f.resumeWidget(app);
  assert.equal(f.widgetFor(app).label, "a");
  f.forgetExtension("app", app.id);
  assert(!f.preferences(app).enabled);
  console.log("PASS permissions, scopes, cleanup, concurrent generation status and revocation");
  const s = load("lib/story-storage.ts"),
    kv = load("lib/kv-db.ts");
  await s.hydrateStoryStorage();
  const meeting = {
    id: "room",
    characterId: "a",
    participantIds: ["a", "b", "a"],
    title: "一起玩",
    scene: { sceneName: "公园" },
    updatedAt: "2026-01-02",
    turns: [
      {
        id: "m",
        role: "assistant",
        sceneName: "公园",
        speakerName: "乙",
        text: "很好",
        at: "2026-01-02T12:00:00.000Z",
        imageRef: "photo",
      },
    ],
  };
  const original = JSON.stringify(meeting);
  const group = await s.continueFacingInStory(meeting, { name: "甲" });
  assert.equal(group.ownerType, "group");
  assert.deepEqual(group.participantIds, ["a", "b"]);
  const again = await s.continueFacingInStory(meeting, { name: "甲" });
  assert.equal(again.id, group.id);
  const next = await s.continueFacingInStory({ ...meeting, id: "two", participantIds: ["b", "a"] }, null);
  assert.equal(next.ownerId, group.ownerId);
  assert.equal(next.characterId, "a");
  assert.equal(s.loadStoryGroups().length, 1);
  assert.equal(JSON.parse(kv.kvGet("story-active-page-map-v1"))["group:" + group.ownerId], next.id);
  assert.notEqual(
    (await s.continueFacingInStory({ ...meeting, id: "three", participantIds: ["a", "b", "c"] }, null))
      .ownerId,
    group.ownerId,
  );
  const single = await s.continueFacingInStory({ ...meeting, id: "one", participantIds: ["a"] }, null);
  assert.equal(single.ownerType, "single");
  assert.equal(JSON.stringify(meeting), original);
  const list = () => s.loadStoryMessages(group.id);
  assert.equal(list().length, 2);
  assert.match(list()[0].rawContent, /公园.*乙.*很好/);
  assert.equal(list()[0].imageRef, "photo");
  assert(!s.saveInterruptedStoryReply(group.id, "  "));
  const part = s.saveInterruptedStoryReply(group.id, "写到一半");
  assert.equal(part.rawContent, "写到一半");
  const follow = s.pushStoryMessage({ sessionId: group.id, role: "user", rawContent: "稍后" });
  const changed = s.saveInterruptedStoryReply(group.id, "第二版", part.id);
  assert.equal(changed.replyVersions.length, 2);
  assert.equal(list().at(-1).id, follow.id);
  s.selectStoryReplyVersion(part.id, part.id);
  assert.equal(list().find((v) => v.id === part.id).rawContent, "写到一半");
  assert.equal(list().length, 4);
  await tick();
  console.log(
    "PASS single/group continuation, exact roster reuse, original turns, partial text, retry version and retained tail",
  );
  const { createPreview, StreamPreview } = load("components/stream-preview-boundary.tsx");
  let renders = 0;
  const store = createPreview("");
  function Parent() {
    renders++;
    return React.createElement(StreamPreview, { store }, (v) => v);
  }
  const root = createRoot(document.querySelector("#root"));
  await act(async () => root.render(React.createElement(Parent)));
  for (let i = 1; i <= 30; i++) await act(async () => store.publish("片段" + i));
  assert.equal(renders, 1);
  assert.equal(document.querySelector("#root").textContent, "片段30");
  await act(async () => root.unmount());
  console.log("PASS 30 preview updates leave history parent at 1 render");
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
