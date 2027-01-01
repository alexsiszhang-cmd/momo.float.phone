// Synthetic records only. The Supabase adapter is entirely in memory.
const { assert, load, mock, tick, createRoot, React, act } = require("./helpers/component-test-env.cjs");
global.fetch = async () => { throw Error("Network disabled"); };

function budgets() {
  const {recentWindowStart} = load("lib/recent-window.ts");
  const {estimateTokens} = load("lib/token-counter.ts");
  const rows = Array.from({length:10000}, (_,i) => ({content: i%2 ? "窗外的雨还没停，玻璃上起了一层薄雾。".repeat(32)+i : "我们在这里等雨停吧。"+i}));
  const costs = rows.map(r=>estimateTokens(r.content)+4);
  for(const budget of [0,1,4,5,costs.at(-1),6000,12000,1e9]){
    let total=costs.reduce((a,b)=>a+b,0), start=0;
    if(budget>0) while(total>budget) total-=costs[start++];
    assert.equal(recentWindowStart(rows,budget),start);
  }
  let reads=0;
  const tracked=rows.map(r=>({get content(){reads++;return r.content;}}));
  const start=recentWindowStart(tracked,6000);
  assert.equal(reads,rows.length-start+1);
  console.log("PASS 10k context, retained",rows.length-start,"estimated",reads);
}

async function story() {
  await load("lib/settings-db.ts").hydrateSettingsDb();
  await load("lib/chat-storage.ts").hydrateChatStorage();
  const s=load("lib/story-storage.ts");
  await s.hydrateStoryStorage();
  const stamp=new Date().toISOString(), ch={id:"local",name:"测试角色",createdAt:stamp,updatedAt:stamp,avatar:"",persona:""};
  load("lib/character-storage.ts").saveCharacters([ch]);
  const main=s.createOrGetStorySession(ch.id);
  const other=s.createOrGetStorySession(ch.id,{branchId:"other"});
  s.pushStoryMessage({sessionId:other.id,role:"user",rawContent:"另一条线"});
  const ids=[];
  for(let i=0;i<85;i++)ids.push(s.pushStoryMessage({sessionId:main.id,role:"user",rawContent:"第"+i+"条"}).id);
  const host=document.getElementById("root"), root=createRoot(host);
  mock("lib/friend-request-engine.ts",{});
  const App=load("components/story/story-app.tsx").StoryApp;
  await act(async()=>{root.render(React.createElement(App,{onClose:()=>{}}));});
  const shown=()=>Array.from(host.querySelectorAll("[data-story-message-id]"),el=>el.getAttribute("data-story-message-id"));
  const click=async text=>{const b=[...host.querySelectorAll("button")].find(b=>b.textContent.includes(text));assert.ok(b,text);await act(async()=>b.click());};
  assert.deepEqual(shown(),ids.slice(-10));
  for(let i=0;i<8;i++){await click("查看更多消息");assert.ok(shown().length<=40);}
  assert.deepEqual(shown(),ids.slice(0,40));
  await click("查看后续");
  assert.deepEqual(shown(),ids.slice(10,50));
  await click("回到最新");
  assert.deepEqual(shown(),ids.slice(-40));
  assert.equal(s.loadStoryMessages(main.id).length,85);
  await act(async()=>root.unmount());
  console.log("PASS story paging, return to newest and branch isolation");
}

async function share(){
  const dl=load("lib/download-utils.ts");
  Object.defineProperty(navigator,"userAgent",{value:"iPhone",configurable:true});
  const opts={nativeShareOnly:true};
  const blob=new Blob(["synthetic"],{type:"application/zip"});
  navigator.canShare=()=>true;
  navigator.share=async({files})=>{assert.equal(files[0].name,"test.zip");assert.equal(files[0].size,blob.size);};
  await dl.downloadFile(blob,"test.zip",opts);
  for(const name of ["AbortError","DataError","NotAllowedError","InvalidStateError"]){
    navigator.share=async()=>{throw new DOMException("mock",name)};
    await assert.rejects(dl.downloadFile(blob,"test.zip",opts),/分享/);
  }
  navigator.canShare=()=>false;
  await assert.rejects(dl.downloadFile(blob,"test.zip",opts),/备用下载/);
  const click=window.HTMLElement.prototype.click;
  let calls=0;
  window.HTMLElement.prototype.click=function(){assert.equal(this.download,"test.zip");calls++};
  try{await dl.downloadFile(blob,"test.zip",{disableNativeShare:true});}finally{window.HTMLElement.prototype.click=click;}
  assert.equal(calls,1);
  console.log("PASS iOS share, cancellation, rejection, unsupported file and fallback");
}

async function cloud() {
  const cfg=load("lib/cloud-backup/config.ts");
  const config={...cfg.DEFAULT_CLOUD_BACKUP_CONFIG,url:"https://test.invalid",key:"mock",keepCount:1};
  for(const keepCount of [1,2,3,"all"]){
    cfg.saveCloudBackupConfig({...config,keepCount,content:"custom",selectedModules:["chat"]});
    const saved=cfg.loadCloudBackupConfig();
    assert.equal(saved.keepCount,keepCount);
    assert.deepEqual(saved.selectedModules,["chat"]);
  }
  const objects=new Map();
  let fail="",rev=0,restored;
  const storage=load("lib/cloud-backup/storage-client.ts");
  Object.assign(storage,{
    ensureBucket:async()=>{},
    listObjects:async(_,prefix,limit,sort,offset=0)=>[...objects.keys()].filter(k=>k.startsWith(prefix)).sort().slice(offset,offset+limit).map(k=>({name:k.slice(prefix.length),size:2})),
    putObject:async(_,name,body)=>{
      if(fail==="upload")throw Error("offline");
      objects.set(name,body instanceof Blob?body:new Blob([body]));
    },
    getObject:async(_,name)=>fail==="corrupt" && name.startsWith("media/") ? new Blob(["bad"]):objects.get(name)??null,
    removeObject:async(_,name)=>{objects.delete(name);}
  });
  const modules=["chat","memory"].map(id=>({id,label:id,sources:[{type:"kv",label:id}]}));
  Object.assign(load("lib/data-management/backup.ts"),{
    getBackupModules:ids=>modules.filter(m=>!ids||ids.includes(m.id)),
    buildSingleSourcePayload:async(m,i,options,collector)=>{
      if(!options.excludeMedia)await collector.add(new Blob(["test media"]));
      return {payload:{moduleId:m.id,sources:[{type:"kv",records:[{key:"example",value:"v"+rev}]}]},records:1,warnings:[]};
    }
  });
  load("lib/data-management/idb.ts").importSource=async(_,overwrite)=>{restored=overwrite;return {added:1,skipped:0,overwritten:0,errors:[]}};
  const engine=load("lib/cloud-backup/engine.ts");
  for(let i=0;i<205;i++)objects.set("manifests/"+(1000+i)+".json",new Blob(["{}"]));
  const list=await engine.listCloudManifests(config);
  assert.equal(list.length,205);assert.equal(list[0].name,"manifests/1204.json");
  objects.clear();
  const run=async(extra={})=>{rev++;await tick();return engine.runCloudBackup({...config,...extra},{
    force:true, moduleIds:extra.content==="custom"?extra.selectedModules:undefined, excludeMedia:extra.content==="regular",
  });};
  const first=await run();
  for(const reason of ["upload","corrupt"]){
    fail=reason;await assert.rejects(run());assert.ok(objects.has(first.manifestName));
  }
  fail="";
  const light=await run({content:"regular"});
  const partial=await run({content:"custom",selectedModules:["chat"]});
  await assert.rejects(run({content:"custom",selectedModules:[]}));
  assert.ok(objects.has(first.manifestName));
  const last=await run();
  assert.ok(!objects.has(first.manifestName));
  for(const r of [light,partial,last])assert.ok(objects.has(r.manifestName));
  await run({keepCount:"all"});await run({keepCount:"all"});
  assert.equal((await engine.listCloudBackups(config)).length,5);
  for(const r of [light,partial,last]){
    restored=undefined;
    const actual=await engine.restoreFromCloudManifest(config,r.manifestName,{overwrite:true});
    assert.deepEqual(actual.errors,[]);assert.equal(restored,r!==light);
  }
  console.log("PASS 205 manifests, failed/corrupt uploads, one/all, scope isolation and restore");
}
async function main(){
  await load("lib/kv-db.ts").hydrateKvDb();
  budgets();await share();await story();await cloud();
}
main().then(()=>process.exit(0)).catch(e=>{console.error(e);process.exit(1)});
