"use client";
import { useEffect, useRef, useState } from "react";
import { kvGet, kvUpdatePersisted, registerKvMigration } from "@/lib/kv-db";
import "@/styles/update-welcome.css";

export const UPDATE_WELCOME_KEY = "momo_update_welcome_2026_11_29_v1";
registerKvMigration(UPDATE_WELCOME_KEY);
export function UpdateWelcomeAnnouncement({ onDone }: { onDone:(done:boolean)=>void }) {
  const [open,setOpen]=useState(false),[remaining,setRemaining]=useState(10),[error,setError]=useState(""),[saving,setSaving]=useState(false);
  const lock=useRef(false);
  useEffect(()=>{
    if(kvGet(UPDATE_WELCOME_KEY)==="acknowledged"){onDone(true);return;}
    setOpen(true);let elapsed=0,last=Date.now();
    const reset=()=>{last=Date.now();};
    const timer=window.setInterval(()=>{const now=Date.now();if(document.visibilityState!=="hidden")elapsed+=now-last;last=now;setRemaining(Math.max(0,Math.ceil((10000-elapsed)/1000)));if(elapsed>=10000)window.clearInterval(timer);},250);
    document.addEventListener("visibilitychange",reset);
    return()=>{window.clearInterval(timer);document.removeEventListener("visibilitychange",reset);};
  },[onDone]);
  async function acknowledge(){
    if(remaining||lock.current)return;lock.current=true;setSaving(true);setError("");
    try{await kvUpdatePersisted(UPDATE_WELCOME_KEY,()=>"acknowledged");setOpen(false);onDone(true);}
    catch{setError("确认状态保存失败，请重试。");}finally{lock.current=false;setSaving(false);}
  }
  if(!open)return null;
  return <div className="modal-overlay update-welcome-overlay" data-ui="modal">
    <section className="modal-dialog momo-welcome-sheet" role="dialog" aria-modal="true"
      aria-labelledby="momo-editorial-title" aria-describedby="momo-welcome-intro">
    <div className="momo-welcome-article" role="region" aria-label="更新说明">
      <header className="momo-welcome-cover">
        <p className="momo-welcome-eyebrow">小手机 <span aria-hidden="true">/</span> 更新手记</p>
        <h2 id="momo-editorial-title">欢迎你<br/>更新到这里！</h2>
        <p className="momo-welcome-lead" id="momo-welcome-intro">今天，约他在哪儿见？<br/>见了面，也可以把手机递给他。</p>
        <span className="momo-welcome-asterisk" aria-hidden="true">✳</span>
      </header>

      <div className="momo-welcome-text">
        <section className="momo-welcome-chapter" aria-labelledby="momo-editorial-meet">
          <header><span aria-hidden="true">01</span><h3 id="momo-editorial-meet">面对面与世界地图</h3></header>
          <p>想去游乐园？选好目的地，叫上几位角色一起出发。到了地方，剧情会区分<strong>谁和你一起到场、谁原本就在那儿</strong>。</p>
          <ul className="momo-welcome-bullets">
            <li><strong>找人，也能悄悄到访。</strong> 在地图上查看角色动向，选个地点去见他。也可以编辑地点、上传或生成自己的地图。</li>
            <li><strong>把那一幕留下来。</strong> 轮到谁说话，就切换谁的立绘与声音。喜欢的场景，可以生成一张 CG。</li>
            <li><strong>接着聊，或另开一段。</strong> 见面记录可以续写、改名和合并。独立见面可在开场参考最近记忆，本次过程不自动写入角色记忆。</li>
          </ul>
        </section>

        <section className="momo-welcome-chapter" aria-labelledby="momo-editorial-phone">
          <header><span aria-hidden="true">02</span><h3 id="momo-editorial-phone">反查岗</h3></header>
          <blockquote>「要不要看看我的手机？」</blockquote>
          <p>在聊天里问一句，角色答应后，就能翻看你授权的聊天、购物、阅读或收藏。想让他主动来查，也可以事先设好授权时间，以及滚动七天内的次数上限。</p>
          <p>偷偷查岗结束后会留下<strong>一张记录卡</strong>。点开就能回放，看看他先点进了哪里，又对什么说了话。</p>
          <p className="momo-welcome-route"><span aria-hidden="true">↳</span><span><strong>功能入口</strong><br/>查手机 → 我的手机 → 设置 → 触发与自主查岗</span></p>
        </section>

        <section className="momo-welcome-chapter" aria-labelledby="momo-editorial-more">
          <header><span aria-hidden="true">03</span><h3 id="momo-editorial-more">还有这些更新</h3></header>
          <dl className="momo-welcome-index">
            <div><dt>剧情与生图</dt><dd>自定义文风和界面，按出镜角色使用参考图，集中查看原图。支持 NAI 自定义配置。</dd></div>
            <div><dt>聊天与语音</dt><dd>一起听、聊天美化、破壁聊天与三合一悬浮球。语音支持 Fish Audio 与 ElevenLabs。</dd></div>
            <div><dt>日记与收藏</dt><dd>角色可以留下偷看日记的感想，获准查看的真实收藏也能在反查岗中展示。</dd></div>
            <div><dt>图片专项备份</dt><dd>扫描面对面、剧情、栖所与聊天的图片，可单独导出，恢复后自动补图。</dd></div>
          </dl>
          <p className="momo-welcome-credit">感谢 <a href="https://github.com/jianchu-in/momo.float.phone/pull/34" target="_blank" rel="noreferrer">alexsiszhang-cmd</a> 对一起听与聊天美化的贡献。</p>
        </section>
      </div>
    </div>
      <footer className="momo-welcome-footer">
        {error && <p role="alert">{error}</p>}
        <button type="button" disabled={remaining > 0 || saving} onClick={() => void acknowledge()}>
          {saving ? "正在保存…" : remaining ? `开始探索 · ${remaining} 秒` : "开始探索"}
        </button>
      </footer>
    </section>
  </div>;
}
