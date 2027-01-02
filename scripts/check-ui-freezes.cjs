// Local synthetic records only. No model requests or external delivery.
const { assert, load, fs, path } = require("./helpers/component-test-env.cjs");
const Dexie = require("dexie").default;
global.fetch = async () => { throw Error("Network disabled"); };

async function checkPages() {
  const { readStoragePages } = load("lib/read-storage-pages.ts");
  const db = new Dexie("ui-freeze-fixture");
  db.version(1).stores({ entries: "key" });
  const values = ["", "1", "10", "2", "中", "😺"].map(key => ({key, value: "v"+key}));
  await db.entries.bulkAdd(values);
  for (const size of [1, 2, 4, 6, 9]) {
    assert.deepEqual(await readStoragePages(db.entries, row => row.key, size), values);
  }
  let page = 0;
  await assert.rejects(readStoragePages(db.entries, row => {
    if (++page === 2) throw Error("interrupted");
    return row.key;
  }, 2), /interrupted/);
  assert.deepEqual(await db.entries.toArray(), values);
  await db.delete();
}

async function checkHistory() {
  const { chatDb } = load("lib/chat-db.ts");
  const chat = load("lib/chat-storage.ts");
  const fixture = (id, order, extra = {}) => ({
    id, order, role:"assistant", sessionId:"one", createdAt:"2026-01-01T00:00:00Z",
    content:"正文", status:"sent", ...extra,
  });
  const directive = "[获取工具：测试]";
  const rows = Array.from({length:1536}, (_,i) => fixture("msg"+i,i+1));
  rows.push(
    fixture("copy",1537,{mediaType:"tool_notice",responseBatchId:"b",rawResponseText:directive}),
    fixture("action",1538,{mediaType:"tool_result",content:directive}),
    fixture("reply",1539,{role:"user",mediaType:"tool_result"}),
    fixture("native",1540,{mediaType:"tool_result",nativeToolResult:{id:"x"}}),
    fixture("other",1,{sessionId:"two",mediaType:"tool_notice",responseBatchId:"b",rawResponseText:directive})
  );
  await chatDb.messages.bulkPut(rows);
  await Promise.all([chat.hydrateChatStorage(),chat.hydrateChatStorage()]);
  const one = chat.loadChatMessages("one");
  assert.equal(one.length,1540);
  assert.deepEqual(one.slice(0,1536),rows.slice(0,1536));
  assert.equal(one.at(-4).mediaType,undefined);
  assert.equal(one.at(-3).mediaType,"tool_call");
  assert.equal(one.at(-3).responseBatchId,"b");
  assert.equal(one.at(-2).role,"tool");
  assert.deepEqual(one.at(-1).nativeToolResult,{id:"x"});
  assert.equal(chat.loadChatMessages("two").filter(x => x.mediaType === "tool_call").length,1);
}

function checkScroll() {
  const { watchStoryScroll } = load("lib/story-reader-scroll.ts");
  const node = document.createElement("div");
  const fire = name => node.dispatchEvent(Object.assign(new window.Event(name),{touches:[]}));
  const set = global.setTimeout, clear = global.clearTimeout;
  const timers = new Set();
  const flush = () => { for (const cb of timers) cb(); timers.clear(); };
  try {
    global.setTimeout = cb => { timers.add(cb); return cb; };
    global.clearTimeout = cb => timers.delete(cb);
    let paused = 0, resumed = 0;
    const cleanup = watchStoryScroll(node, () => paused++, () => resumed++);
    fire("touchstart");
    fire("scroll");
    flush();
    assert.deepEqual([paused,resumed],[1,0]);
    fire("touchend");
    fire("scroll");
    fire("scroll");
    assert.equal(timers.size,1);
    flush();
    assert.equal(resumed,1);
    fire("touchstart");
    fire("touchcancel");
    flush();
    assert.equal(resumed,2);
    fire("wheel");
    cleanup();
    fire("touchstart");
    flush();
    assert.deepEqual([paused,resumed],[3,2]);
  } finally { global.setTimeout = set; global.clearTimeout = clear; }
}

// Expose private functions only in this test; exercise actual stream parsing
// against a single buffered response, including cancellation between batches.
async function checkBurst() {
  const ts = require("typescript");
  const vm = require("node:vm");
  const source = fs.readFileSync(path.resolve(__dirname,"../lib/chat-engine.ts"),"utf8");
  const code = source.slice(source.indexOf("function parseSseEvents("),source.indexOf("export async function sendLLMStreamRequest("));
  const env = {
    ...load("lib/llm-provider-adapter.ts"), ...load("lib/sse-json.ts"), ...load("lib/abort-utils.ts"),
    TextDecoder, performance:{now:()=>20*turns++}, setTimeout:cb=>{yields++;setTimeout(cb,0);},
  };
  let turns=0, yields=0;
  vm.runInNewContext(ts.transpile(code,{target:ts.ScriptTarget.ES2022}),env);
  const expected = Array.from({length:257},(_,i)=>String(i)+"节");
  const response = () => new Response(expected.map(content=>"data: "+JSON.stringify({choices:[{delta:{content}}]})+"\n\n").join(""));
  let received = "";
  const result = await env.readSseStream(response(),"openai-compatible",{onDelta:text=>{received+=text;}},false);
  assert.equal(received,expected.join(""));
  assert.equal(result.content,received);
  assert(yields>0);
  const controller = new AbortController();
  await assert.rejects(env.readSseStream(response(),"openai-compatible",{
    onDelta:()=>controller.abort(),
  },false,controller.signal),{name:"AbortError"});
}

(async()=>{
  checkScroll();
  await checkPages();
  await checkHistory();
  await checkBurst();
  console.log("PASS: touch and momentum, storage pages, legacy tool history, stream bursts");
})().catch(e=>{ console.error(e);process.exitCode=1; });
