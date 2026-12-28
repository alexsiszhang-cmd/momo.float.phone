// Synthetic IndexedDB, no account, model, music service or external messages.
const { assert, React, act, createRoot, load, tick } = require("./helpers/component-test-env.cjs");
const Dexie = require("dexie").default;
global.fetch = async () => { throw Error("unexpected network request"); };

async function apps() {
  const store = load("lib/optional-apps.ts");
  const { OptionalApps } = load("components/optional-apps.tsx");
  const { ICONS } = load("lib/desktop-config.ts");
  const ids = ["xiaohongshu","cocreate","shopping","reading","dwelling","diary","facing","music","mixology"];
  assert.deepEqual(store.OPTIONAL_APPS, ids);
  assert.throws(() => store.setAppInstalled("chat", false));
  const host = document.getElementById("root");
  const root = createRoot(host);
  const mount = () => act(async () => root.render(React.createElement(OptionalApps)));
  const click = name => act(async () => host.querySelector('[aria-label="'+name+'"]').click());
  localStorage.setItem("saved-layout", "keep");
  await mount();
  for (const id of ids) {
    await click("卸载"+ICONS[id].label);
    assert(store.appInstalled(id));
    await click("确认卸载"+ICONS[id].label);
    assert(!store.appInstalled(id));
  }
  assert(!store.appInstalled("mix_session:abc"));
  for (const id of Object.keys(ICONS).filter(id => !ids.includes(id))) assert(store.appInstalled(id));
  await act(async () => root.render(null));
  await mount();
  assert.match(host.textContent, /已安装 0 \/ 9/);
  for (const id of ids) await click("装回"+ICONS[id].label);
  assert(store.appInstalled("mix_session:abc"));
  assert.equal(localStorage.getItem("saved-layout"), "keep");
  assert.equal(store.disabledApps().size, 0);
  await act(async () => root.unmount());
}
async function history() {
  await load("lib/kv-db.ts").hydrateKvDb();
  await load("lib/settings-db.ts").hydrateSettingsDb();
  const chat=load("lib/chat-storage.ts"), {chatDb}=load("lib/chat-db.ts");
  const messages=Array.from({length:1000},(_,i)=>({
    sessionId:"a", id:"m"+(i*713%1000), order:i+1, role:"assistant",content:"line "+i,
    createdAt:new Date(1700000000000+i).toISOString()
  }));
  await chatDb.messages.bulkPut(messages);
  await chat.hydrateChatStorage();
  assert.equal(chat.loadChatMessages("a",20)[0].order,981);
  const sort=Array.prototype.sort;
  let largeSorts=0;
  try {
    Array.prototype.sort=function(...args){ if(this.length>=1000) largeSorts++;return sort.apply(this,args); };
    for(let i=0;i<10;i++) assert.equal(chat.loadChatMessages("a",20).at(-1).order,1000);
  } finally { Array.prototype.sort=sort; }
  assert.equal(largeSorts,0);
  chat.editChatMessage(messages.at(-1).id,"changed");
  assert.equal(chat.loadChatMessages("a",1)[0].content,"changed");
  chat.pushChatMessage({sessionId:"a",role:"user",content:"new"});
  assert.equal(chat.loadChatMessages("a",1)[0].content,"new");

  const s=load("lib/story-storage.ts");
  const pending=s.hydrateStoryStorage();
  assert.equal(s.hydrateStoryStorage(),pending);
  await pending;
  const main=s.createOrGetStorySession("a"), branch=s.createOrGetStorySession("a",{branchId:"branch"});
  s.updateStorySession(main.id,{title:"更新"});
  assert.equal(s.loadStorySessions().find(row=>row.id===main.id).title,"更新");
  s.pushStoryMessage({sessionId:branch.id,role:"assistant",rawContent:"独立"});
  for(let i=0;i<64;i++)s.pushStoryMessage({sessionId:main.id,role:"assistant",rawContent:"第"+i+"轮"});
  const rows=s.loadStoryMessages(main.id);
  const characters=load("lib/character-storage.ts"), settings=load("lib/settings-storage.ts");
  characters.loadCharacters=()=>[{id:"a",name:"合成角色"}];
  Object.assign(settings,{loadBindingConfig:()=>({characterBindings:[]}),resolveBinding:()=>({apiConfigId:"fake"}),
    loadApiConfigs:()=>[{id:"fake"}],loadPresets:()=>[],loadRegexes:()=>[],loadWorldBooks:()=>[],resolveUserIdentity:()=>null});
  const {rebuildStorySessionRenderCache}=load("lib/story-engine.ts");
  const refresh=rebuildStorySessionRenderCache("a",main.id,{staleOnly:true});
  assert(s.loadStoryMessages(main.id).filter(m=>m.parserVersion!=null).length<=24);
  s.editStoryMessage(rows[0].id,"并发编辑");
  s.deleteStoryMessage(rows[2].id);
  await refresh;
  const next=await rebuildStorySessionRenderCache("a",main.id,{staleOnly:true});
  assert.equal(next.find(m=>m.id===rows[0].id).rawContent,"并发编辑");
  assert(!next.some(m=>m.id===rows[2].id));
  assert(next.every(m=>m.parserVersion!=null));
  const unchanged=await rebuildStorySessionRenderCache("a",main.id,{staleOnly:true});
  assert(unchanged.every((m,i)=>m===next[i]));
  assert.equal(s.loadStoryMessages(branch.id)[0].rawContent,"独立");
  await tick();
}
async function dwelling(){
  const db=new Dexie("AiPhoneDwellingDB");
  db.version(3).stores({layouts:"characterId",itemHtml:"id, characterId"});
  await db.itemHtml.bulkPut(["a","b"].map(id=>({id:id+"_room_item",characterId:id,html:"page "+id})));
  const d=load("lib/dwelling-storage.ts");
  await d.hydrateDwellingStorage();
  assert.equal(d.readItemHtmlCache("a","room","item"),null);
  assert.equal((await d.loadAllItemHtmlForChar("a")).room_item,"page a");
  assert.equal(d.readItemHtmlCache("b","room","item"),null);
  db.close();
}
apps().then(history).then(dwelling).then(()=>{console.log("PASS optional apps, history indexes, render batches and deferred dwelling pages");process.exit(0);})
.catch(e=>{console.error(e);process.exit(1);});
