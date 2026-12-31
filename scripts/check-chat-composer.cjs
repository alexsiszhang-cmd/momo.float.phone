// Storage and component integration checks; no real API requests or financial services.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
require('fake-indexeddb/auto');
const { window } = require('linkedom').parseHTML('<html><body><div id="root"></div></body></html>');
Object.assign(global, { window, document: window.document, HTMLElement: window.HTMLElement, Node: window.Node, Event: window.Event, CustomEvent: window.CustomEvent, IS_REACT_ACT_ENVIRONMENT: true });
const local = new Map();
global.localStorage = window.localStorage = { getItem: key => local.get(key) ?? null, setItem: (key, value) => local.set(key, value), removeItem: key => local.delete(key), key: i => [...local.keys()][i], get length() { return local.size; } };
global.requestAnimationFrame = cb => setTimeout(cb, 0); global.cancelAnimationFrame = clearTimeout;
global.ResizeObserver = class { observe() {} disconnect() {} };
window.HTMLElement.prototype.scrollIntoView = function() {};
window.HTMLElement.prototype.scrollTo = function(value) { this.scrollTop = value.top; };
window.HTMLElement.prototype.getBoundingClientRect = function() {
  const top = this.dataset.testTop ? Number(this.dataset.testTop) : 0;
  const height = this.dataset.reverseSession ? 60 : 350;
  return { x: 0, y: top, top, bottom: top + height, left: 0, right: 390, width: 390, height };
};
const project = path.resolve(__dirname, '..'), resolve = Module._resolveFilename;
Module._resolveFilename = function(request, parent, ...rest) { return resolve.call(this, request.startsWith('@/') ? path.join(project, request.slice(2)) : request, parent, ...rest); };
for (const ext of ['.ts', '.tsx']) require.extensions[ext] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText, filename);
require.extensions['.css'] = () => {};
const load = name => require(path.join(project, name));
function mock(name, exports) { const id = path.join(project, name); require.cache[id] = { id, filename: id, loaded: true, exports }; }
const abort = load('lib/abort-utils.ts');
mock('lib/abort-utils.ts', { ...abort, abortableDelay: async (_ms, signal) => { abort.throwIfAborted(signal); await new Promise(resolve => setTimeout(resolve, 0)); abort.throwIfAborted(signal); } });
let calls = [], responder;
mock('lib/chat-engine.ts', { sendLLMStreamRequest: async (...args) => {
  const data = JSON.parse(args[2][1].content).当前内容;
  const prompt = args[2][0].content;
  const kind = prompt.includes('单行JSON头') ? 'conversation' : prompt.includes('是否同意用户邀请') ? 'invite' : prompt.includes('为给出的应用安排') ? 'desktop' : prompt.includes('当前屏幕可见') ? 'chat' : prompt.includes('你已打开用户资产') ? 'assets' : prompt.includes('查看允许的购物车') ? 'shopping' : prompt.includes('查看允许的历史记录') ? 'browser' : prompt.includes('只看书架书名') ? 'reading' : prompt.includes('发现「该APP') ? 'locked' : prompt.includes('用户刚刚说') ? 'blocked' : 'generate';
  calls.push({ kind, data });
  const result = await responder(kind, data, args[5].signal, args[6]);
  return { content: typeof result === 'string' ? result : JSON.stringify(result) };
} });
const React = require('react'), { act } = React, { createRoot } = require('react-dom/client');
const tick = () => new Promise(resolve => setTimeout(resolve, 5));
const vm=require('node:vm');
async function main(){
 window.requestAnimationFrame=global.requestAnimationFrame;window.cancelAnimationFrame=global.cancelAnimationFrame;
 Object.assign(window,{innerWidth:390,innerHeight:844});
 let scale=1,top=0;const viewport=new window.EventTarget();Object.assign(viewport,{offsetLeft:0,offsetTop:0,width:390,height:844});window.visualViewport=viewport;
 global.getComputedStyle=el=>({overflow:el.style.overflow||'visible',overflowX:'',overflowY:''});
 const observers=[];global.ResizeObserver=class{constructor(cb){this.cb=cb;observers.push(this);}observe(){}disconnect(){this.disconnected=true;}};
 for(const [name,value]of Object.entries({clientWidth:390,clientHeight:844,offsetWidth:390,offsetHeight:844,clientTop:0,clientLeft:0}))Object.defineProperty(window.HTMLElement.prototype,name,{configurable:true,get:()=>value});
 window.HTMLElement.prototype.getBoundingClientRect=function(){const header=this.matches('.page-header');const height=header?100:844;return{left:0,right:390*scale,top,bottom:top+height*scale,width:390*scale,height:height*scale};};
 const {useChatComposerViewport}=load('components/chat/use-chat-composer-viewport.ts');
 const runtime=load('lib/chat-plugin-runtime.ts').getChatPluginRuntime();let pluginClicks=0,disposals=0;
 runtime.slots.set('chat.inputToolbar',[{pluginId:'fixture',mount(el){const button=document.createElement('button');button.textContent='插件快捷功能';button.onclick=()=>pluginClicks++;el.append(button);return()=>disposals++;}}]);
 const roomSource=fs.readFileSync(path.join(project,'components/chat/chat-room.tsx'),'utf8');
 const composerSource=roomSource.slice(roomSource.indexOf('const ChatTextInputBar ='),roomSource.indexOf('const OfflineTextInputBar ='));
 const module={exports:{}};
 const sandbox={module,exports:module.exports,require,console,setTimeout,clearTimeout,window,document,requestAnimationFrame,ResizeObserver,...React,...require('lucide-react'),useChatComposerViewport,
 useDisabledApps:load('components/optional-apps.tsx').useDisabledApps,
 usePerformanceSettings:load('components/use-performance-settings.ts').usePerformanceSettings,ChatPluginSlot:load('components/chat/chat-plugin-slot.tsx').ChatPluginSlot,
 shouldSendChatInputOnEnter:load('lib/chat-input-keyboard.ts').shouldSendChatInputOnEnter,
 getCustomChatPlusPresentation:action=>action.presentation||'panel',StickerSearchSuggest:load('components/chat/sticker-search-suggest.tsx').StickerSearchSuggest,EmojiPanel:()=>React.createElement('div',{'data-fixture':'emoji'}),StickerPanel:()=>React.createElement('div',{'data-fixture':'sticker'})};
 vm.runInNewContext(ts.transpileModule(composerSource+'\nexports.Composer=ChatTextInputBar;',{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText,sandbox);
 const Composer=module.exports.Composer,host=document.getElementById('root');const root=createRoot(host),events=[];
 const callbacks=Object.fromEntries(['onClearQuote','onToggleOfflineMode','onClosePanels','onToggleEmojiPanel','onToggleStickerPanel','onTogglePlusMenu','onToggleTheaterMode','onCloseTheaterMode','onOpenRichModal','onOpenCustomPlusAction','onStartVideoCall','onStartVoiceCall','onReversePhone','onStopGeneration','onTriggerAIResponse','onSendSticker'].map(name=>[name,(value)=>events.push([name,value])]));
 let props={...callbacks,characterName:'测试角色',characterId:'c',isGroup:false,isSpectator:false,muteUntilMs:0,isGenerating:false,theaterMode:false,enterToSendEnabled:true,storyEntryEnabled:true,quotingMessage:null,showEmojiPanel:false,showStickerPanel:false,showPlusMenu:true,customPlusActions:[{id:'web',label:'网页',presentation:'panel'}],onSendText:(text)=>{events.push(['send',text]);return true;},isIMessage:true};
 const render=async patch=>{props={...props,...patch};await act(async()=>{root.render(React.createElement('section',{className:'chat-room-wrapper','data-imessage-private':props.isIMessage?'':undefined},React.createElement('header',{className:'page-header'}),React.createElement(Composer,props)));await tick();});};
 await render({});const composer=()=>host.querySelector('.chat-input-bar');
 assert.equal(composer().style.getPropertyValue('--chat-composer-limit'),'422px');assert.equal(composer().style.getPropertyValue('--chat-composer-bottom'),'0px');
 assert.ok(composer().querySelector('.chat-composer-panels .chat-plugin-input-toolbar [data-chat-plugin="fixture"]'));
 assert.equal(composer().querySelector('textarea').parentElement.className,'chat-composer-entry');
 assert.ok(composer().querySelector('[aria-label="一起听"]'));assert.ok(composer().querySelector('[aria-label="网页"]'));assert.equal(composer().querySelector('.imessage-composer-subject'),null);
 await act(async()=>composer().querySelector('[data-chat-plugin="fixture"] button').click());assert.equal(pluginClicks,1);
 for(const [label,event]of [['网页','onOpenCustomPlusAction'],['他来查岗','onReversePhone'],['剧情入口','onToggleOfflineMode'],['语音通话','onStartVoiceCall']]){
  await act(async()=>composer().querySelector('.chat-plus-menu [aria-label="'+label+'"]').click());assert.equal(events.at(-1)[0],event);
 }
 assert.ok(composer().querySelector('[aria-label="语音消息"]'));
 assert.equal(composer().querySelector('[aria-label="发送"]'),null,'empty iMessage has one voice action in the trailing slot');
 await act(async()=>composer().querySelector('[aria-label="语音消息"]').click());
 assert.deepEqual(events.at(-1),['onOpenRichModal','voice_msg']);
 const input=composer().querySelector('textarea'),inputProps=input[Object.keys(input).find(k=>k.startsWith('__reactProps$'))];
 await act(async()=>inputProps.onChange({target:{value:'正常发送测试',style:{},scrollHeight:22}}));
 assert.equal(composer().querySelector('[aria-label="发送"]').disabled,false,'typing must enable send');
 assert.equal(composer().querySelector('[aria-label="语音消息"]'),null,'send replaces voice while composing');
 await act(async()=>composer().querySelector('[aria-label="发送"]').click());assert.ok(events.some(e=>e[0]==='send'&&e[1]==='正常发送测试'));
 await render({isGenerating:true});
 assert.ok(composer().querySelector('[aria-label="停止本轮生成"]'));
 assert.equal(composer().querySelector('[aria-label="语音消息"]'),null);
 await act(async()=>composer().querySelector('[aria-label="停止本轮生成"]').click());
 assert.equal(events.at(-1)[0],'onStopGeneration');
 await render({isGenerating:false});
 await act(async()=>{Object.assign(viewport,{height:400,offsetTop:100});viewport.dispatchEvent(new window.Event('resize'));await tick();});
 assert.equal(composer().style.getPropertyValue('--chat-composer-limit'),'200px');assert.equal(composer().style.getPropertyValue('--chat-composer-bottom'),'344px');
 scale=.8;top=20;await act(async()=>{viewport.offsetTop=20;viewport.height=300;viewport.dispatchEvent(new window.Event('scroll'));await tick();});assert.equal(composer().style.getPropertyValue('--chat-composer-limit'),'188px','scaled CSS pixels');
 await render({showPlusMenu:false,showEmojiPanel:true});assert.ok(composer().querySelector('[data-fixture="emoji"]'));assert.equal(composer().querySelector('.chat-plus-menu'),null);assert.ok(disposals>0);
 // Hidden rooms release sizing observers and remeasure on return. Linkedom returns
 // undefined and browsers return an empty string for a removed custom property.
 await render({roomVisible:false});
 assert.ok(observers.every(o=>o.disconnected));
 assert.equal(composer().style.getPropertyValue('--chat-composer-limit') ?? '', '');
 await render({roomVisible:true});
 assert.equal(composer().style.getPropertyValue('--chat-composer-limit'),'188px');
 await render({isIMessage:false,showPlusMenu:true,showEmojiPanel:false});assert.equal(composer().querySelector('textarea').parentElement,composer(),'classic direct-child custom CSS still works');assert.equal(composer().style.getPropertyValue('--chat-composer-limit') ?? '','');
 // Keyboard opens once, then the browser pans without emitting a final event.
 const classic=composer().querySelector('textarea');
 assert.ok(classic.hasAttribute('data-local-keyboard-viewport'));
 const classicProps=classic[Object.keys(classic).find(k=>k.startsWith('__reactProps$'))];
 await act(async()=>classicProps.onFocus({target:{blur(){assert.fail('closing the panel must not blur');}}}));
 assert.equal(events.at(-1)[0],'onClosePanels');
 scale=1; top=0; Object.assign(viewport,{height:500,offsetTop:0});
 Object.defineProperty(document,'activeElement',{value:classic,configurable:true});
 await act(async()=>{classic.dispatchEvent(new window.Event('focus'));await tick();});
 const inset=()=>composer().style.getPropertyValue('--chat-composer-bottom');
 assert.equal(inset(),'344px');
 viewport.offsetTop=304;
 await act(async()=>{await new Promise(resolve=>setTimeout(resolve,510));});
 assert.equal(inset(),'40px','no second tap needed after native pan');
 await act(async()=>{viewport.offsetTop=344;viewport.dispatchEvent(new window.Event('scroll'));await tick();});
 assert.equal(inset(),'0px','native pan already revealed the whole bar');
 await act(async()=>{viewport.offsetTop=0;viewport.dispatchEvent(new window.Event('resize'));await tick();});
 assert.equal(inset(),'344px');
 delete document.activeElement;
 await act(async()=>{classic.dispatchEvent(new window.Event('blur'));await tick();});
 assert.equal(inset(),'0px','blur clears stale keyboard height');
 viewport.height=844;
 // The same mounted composer must react to the real settings page, including pending queries.
 await load('lib/kv-db.ts').hydrateKvDb();
 const stickers=load('lib/custom-sticker-storage.ts'),theme=load('lib/theme-storage.ts');
 const packs=stickers.loadStickerPacksForCharacters,assets=theme.getStickerAssetMap;
 const reads=[],scopes=[];
 stickers.loadStickerPacksForCharacters=ids=>{
   scopes.push([...ids]);
   return [{id:'pack',stickers:Array.from({length:300},(_,i)=>({id:String(i),name:'测试'+i,assetId:'local'+i}))}];
 };
 theme.getStickerAssetMap=async ids=>{reads.push(ids);return {};};
 mock('lib/data-management/backup.ts',{formatBytes:String});
 mock('lib/storage-space.ts',{scanStorageSpace:async()=>[]});
 const settings=document.createElement('div'),settingsRoot=createRoot(settings);
 await act(async()=>settingsRoot.render(React.createElement(load('components/settings/performance-settings.tsx').PerformanceSettings)));
 const toggle=()=>act(async()=>settings.querySelector('[role="switch"]').click());
 const field=()=>{const ta=composer().querySelector('textarea');return ta[Object.keys(ta).find(k=>k.startsWith('__reactProps$'))];};
 const type=value=>act(async()=>field().onChange({target:{value,style:{},scrollHeight:21}}));
 const wait=()=>act(async()=>{await new Promise(resolve=>setTimeout(resolve,330));});
 const count=()=>composer().querySelectorAll('.sticker-search-suggest button').length;
 await render({showPlusMenu:false});
 await type('测试');await toggle();await wait();
 assert.equal(scopes.length,0,'disabling cancels debounce');
 await type('测试1');await wait();assert.equal(scopes.length,0);
 await toggle();await wait();
 assert.equal(count(),12);assert.deepEqual(scopes,[['c']]);assert.equal(reads[0].length,12);
 assert.equal(reads[0][0],'local1');
 await toggle();assert.equal(count(),0,'already visible suggestions close immediately');
 assert.equal(field().value,'测试1','toggle retains draft');
 await render({isGroup:true,stickerCharacterIds:['a','b'],isIMessage:true});
 await type('测试2');await wait();assert.equal(reads.length,1);
 await act(async()=>field().onCompositionStart());await toggle();await wait();
 assert.equal(reads.length,1,'do not search during IME composition');
 await act(async()=>field().onCompositionEnd());await wait();
 assert.equal(count(),12);assert.deepEqual(scopes.at(-1),['a','b']);
 let finish;
 theme.getStickerAssetMap=()=>new Promise(resolve=>{finish=resolve;});
 await type('测试299');await wait();assert.equal(count(),0);
 await toggle();await act(async()=>finish({local299:'data:image/png,fixture'}));
 assert.equal(count(),0,'late result cannot reopen disabled suggestions');
 await render({showStickerPanel:true});assert.ok(composer().querySelector('[data-fixture="sticker"]'));
 await act(async()=>settingsRoot.unmount());
 stickers.loadStickerPacksForCharacters=packs;theme.getStickerAssetMap=assets;
 console.log('PASS live suggestion settings, IME, private/group, 300 stickers, cancelled reads and manual panel');
 await act(async()=>root.unmount());assert.ok(observers.every(o=>o.disconnected));
 // Actual PWA marker lifecycle, including the existing explicit display-mode preference.
 let standalone=true;Object.defineProperty(global,'navigator',{configurable:true,value:{userAgent:'iPhone',platform:'iPhone',maxTouchPoints:5,get standalone(){return standalone;}}});
 window.matchMedia=q=>{const target=new window.EventTarget();target.matches=q.includes('standalone')&&standalone;return target;};document.cookie='';
 const {PWAManifestInjector}=load('components/pwa-manifest-injector.tsx');const pwaRoot=createRoot(host);
 await act(async()=>pwaRoot.render(React.createElement(PWAManifestInjector)));assert.equal(document.documentElement.dataset.iosPwa,undefined);assert.equal(document.documentElement.dataset.pwaDisplayMode,undefined);
 document.cookie='pwa_display_mode=standalone';await act(async()=>window.dispatchEvent(new window.Event('pwa-display-mode-changed')));assert.equal(document.documentElement.dataset.pwaDisplayMode,'standalone');
 standalone=false;await act(async()=>window.dispatchEvent(new window.Event('pageshow')));assert.equal(document.documentElement.dataset.iosPwa,undefined);
 navigator.userAgent='Android';standalone=true;await act(async()=>window.dispatchEvent(new window.Event('pageshow')));assert.equal(document.documentElement.dataset.iosPwa,undefined);
 await act(async()=>pwaRoot.unmount());assert.equal(document.documentElement.dataset.pwaDisplayMode,undefined);
 require('postcss').parse(fs.readFileSync(path.join(project,'styles/chat-composer.css'),'utf8'));
 console.log('PASS real composer/plugin components: send + menu actions, classic DOM, exclusive panels, viewport/keyboard/scaling budgets, observer cleanup, restored PWA preference lifecycle. No native iOS visual validation.');
}
main().then(()=>process.exit(0)).catch(error=>{console.error(error.stack??error);process.exit(1);});
