// public, read-only job-hunt board for friends: /b/<token>. never shows notes, JD, contacts, resumes or emails.
import { json, sha256, rand } from "../../lib/auth.js";
import { ensureBoard } from "../../lib/board.js";
import { listItems } from "../../lib/store.js";
import { stats } from "../../lib/stats.js";
import { notify } from "../../lib/push.js";

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const LBL = { applied: "applied", assessment: "assessment", call: "got a call", interview: "interview", offer: "OFFER", rejected: "rejected", ghosted: "ghosted" };
const COL = { applied: "#2338ff", assessment: "#00a8b5", call: "#ff6a00", interview: "#a62bff", offer: "#0a9e5f", rejected: "#ff2d55", ghosted: "#8c91b8" };
const EMOJI = ["🔥", "👏", "💪", "🫶", "🍀"];
const html = (b, s = 200) => new Response(b, { status: s, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow", "referrer-policy": "no-referrer" } });

async function load(env, token) {
  if (!env.DB || !/^[a-f0-9]{24}$/.test(token || "")) return null;
  await ensureBoard(env);
  const b = await env.DB.prepare("SELECT * FROM boards WHERE token = ? AND enabled = 1").bind(token).first();
  if (!b) return null;
  const u = await env.DB.prepare("SELECT name FROM users WHERE id = ?").bind(b.user_id).first();
  return { b, first: String((u && u.name) || "").split(/\s+/)[0] || "your friend" };
}
const gone = () => html(`<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>receipts.</title><body style="font:18px system-ui;background:#2338ff;color:#fff;display:grid;place-items:center;min-height:100vh;margin:0;text-align:center;padding:24px"><div><div style="font-size:48px">🧾</div><p>this board is private now (or the link changed).</p></div>`, 404);

export async function onRequestGet({ env, params }) {
  const d = await load(env, params.token); if (!d) return gone();
  const { b, first } = d, items = await listItems(env, b.user_id), st = stats(items), names = b.show !== "stats";
  const title = esc(b.title || first + "'s job hunt");
  const max = Math.max(1, ...st.days14);
  const bars = st.days14.map((n, i) => `<i style="height:${Math.max(6, n / max * 100)}%" class="${n ? "on" : ""}${i === 13 ? " now" : ""}" title="${n} applied"></i>`).join("");
  const pipe = Object.entries(st.stages).filter(([, n]) => n).map(([k, n]) => `<div style="flex-grow:${n};background:${COL[k]}" title="${LBL[k]} ${n}"></div>`).join("");
  const legend = Object.entries(st.stages).filter(([, n]) => n).map(([k, n]) => `<span style="--c:${COL[k]}">${LBL[k]} · ${n}</span>`).join("");
  const live = items.filter(i => !i.sample && ["offer", "interview", "call", "assessment", "applied"].includes(i.status)).sort((a, c) => ["offer", "interview", "call", "assessment", "applied"].indexOf(a.status) - ["offer", "interview", "call", "assessment", "applied"].indexOf(c.status) || (c.applied || "").localeCompare(a.applied || "")).slice(0, 36);
  const cards = names ? live.map(i => `<div class="c" style="--c:${COL[i.status]}"><b>${esc(i.company)}</b><span>${esc(i.role)}</span><em>${LBL[i.status]}</em></div>`).join("") : "";
  const sad = st.rejected + st.ghosted;
  const page = `<!doctype html><html lang=en><head><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><meta name=robots content="noindex,nofollow"><meta name=theme-color content="#2338ff"><title>${title} · receipts.</title>
<link href="https://fonts.googleapis.com/css2?family=Unbounded:wght@600;900&family=DM+Sans:wght@400;600;700&display=swap" rel=stylesheet>
<style>*{box-sizing:border-box}body{margin:0;background:#2338ff radial-gradient(rgba(255,255,255,.13) 1.2px,transparent 1.3px) 0 0/24px 24px;color:#fff;font:16px/1.5 "DM Sans",system-ui,sans-serif;min-height:100vh}
.w{max-width:760px;margin:0 auto;padding:22px 16px 60px}.br{font:900 15px Unbounded,sans-serif}.br i{display:inline-grid;place-items:center;width:26px;height:26px;border-radius:7px;background:#ffe23d;color:#1a1600;font-style:normal;margin-right:8px}
h1{font:900 clamp(28px,7vw,46px)/1.05 Unbounded,sans-serif;margin:18px 0 6px}p.s{opacity:.85;margin:0 0 20px}
.stubs{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px}.st{background:#fff;color:#121433;border-radius:14px;padding:14px;transform:rotate(var(--r,0deg));box-shadow:0 14px 24px -14px rgba(0,0,30,.7)}.st b{display:block;font:900 34px/1 Unbounded,sans-serif}.st span{font-size:13px;color:#5d6290;font-weight:600}
.box{background:#fff;color:#121433;border-radius:18px;padding:16px;margin-top:14px}.box h2{font:900 13px Unbounded,sans-serif;margin:0 0 10px;text-transform:uppercase;letter-spacing:.04em}
.bars{display:flex;gap:5px;align-items:flex-end;height:64px}.bars i{flex:1;background:#e3e5f3;border-radius:5px 5px 2px 2px;min-height:6px}.bars i.on{background:#2338ff}.bars i.now{background:#ffb800}
.pipe{display:flex;height:16px;border-radius:99px;overflow:hidden;background:#e3e5f3;gap:2px}.lg{display:flex;flex-wrap:wrap;gap:6px 14px;margin-top:10px;font-size:13px;font-weight:700}.lg span::before{content:"";display:inline-block;width:10px;height:10px;border-radius:50%;background:var(--c);margin-right:6px}
.cs{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:10px}.c{border:2px solid var(--c);border-radius:12px;padding:10px 12px;position:relative}.c b{display:block;font-weight:700}.c span{display:block;font-size:13px;color:#5d6290}.c em{position:absolute;top:9px;right:10px;font:800 10px Unbounded,sans-serif;font-style:normal;color:var(--c);text-transform:uppercase}.c b{padding-right:74px}
.em{display:flex;gap:8px;margin:6px 0 12px}.em button{font-size:24px;background:#f0f2ff;border:2px solid transparent;border-radius:12px;padding:6px 12px;cursor:pointer}.em button[aria-pressed=true]{border-color:#2338ff;background:#fff;transform:scale(1.1)}
input,textarea{width:100%;font:inherit;border:2px solid #e3e5f3;border-radius:12px;padding:10px 12px;margin-bottom:10px;color:#121433}textarea{resize:vertical}.go{background:#ffe23d;color:#1a1600;border:0;border-radius:99px;padding:12px 22px;font:800 14px Unbounded,sans-serif;cursor:pointer}.go:disabled{opacity:.5}
.ok{font-weight:700;color:#0a9e5f}.ft{text-align:center;opacity:.8;margin-top:26px;font-size:14px}.ft a{color:#ffe23d}.sad{opacity:.85;font-size:14px;margin-top:10px}
@media (prefers-reduced-motion:no-preference){.st{animation:in .5s both}.st:nth-child(2){animation-delay:.07s}.st:nth-child(3){animation-delay:.14s}.st:nth-child(4){animation-delay:.21s}@keyframes in{from{opacity:0;transform:translateY(14px) rotate(var(--r,0deg))}}}</style></head>
<body><div class=w><div class=br><i>r</i>receipts.</div><h1>${title}</h1><p class=s>a live look at ${esc(first)}'s job hunt. cheer them on at the bottom 👇</p>
<div class=stubs><div class=st style="--r:-1.5deg"><b>${st.total}</b><span>apps sent</span></div><div class=st style="--r:1deg"><b>${st.rate}%</b><span>heard back</span></div><div class=st style="--r:-.8deg"><b>${st.interviews}</b><span>calls + interviews</span></div><div class=st style="--r:1.4deg"><b>${st.offers}</b><span>offers</span></div><div class=st style="--r:-1deg"><b>${st.streak}🔥</b><span>day streak</span></div></div>
<div class=box><h2>last 14 days</h2><div class=bars>${bars}</div></div>
<div class=box><h2>where everything's at</h2><div class=pipe>${pipe}</div><div class=lg>${legend}</div>${sad ? `<p class=sad>${sad} didn't work out or went quiet. that's part of the game, the right one is coming.</p>` : ""}</div>
${cards ? `<div class=box><h2>in the arena</h2><div class=cs>${cards}</div></div>` : ""}
<div class=box id=ch><h2>send ${esc(first)} some energy</h2><div class=em id=em>${EMOJI.map((e, i) => `<button type=button aria-pressed="${i === 0}" data-e="${e}">${e}</button>`).join("")}</div><input id=nm maxlength=30 placeholder="your name (optional)"><textarea id=ms rows=2 maxlength=140 placeholder="you got this. (140 chars max)"></textarea><button class=go id=go>send cheer</button> <span class=ok id=ok></span></div>
<div class=ft>made with <a href="/">receipts.</a> · only ${esc(first)} can edit this</div></div>
<script>let em="🔥";document.getElementById("em").onclick=e=>{const b=e.target.closest("button");if(!b)return;em=b.dataset.e;[...e.currentTarget.children].forEach(x=>x.setAttribute("aria-pressed",x===b))};
document.getElementById("go").onclick=async()=>{const g=document.getElementById("go"),ok=document.getElementById("ok");g.disabled=true;try{const r=await fetch(location.pathname,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({emoji:em,name:document.getElementById("nm").value,msg:document.getElementById("ms").value})});const d=await r.json();ok.textContent=r.ok?"sent! they'll get a ping 🫶":(d.error||"couldn't send");if(r.ok){document.getElementById("ms").value=""}}catch{ok.textContent="couldn't send, try again"}setTimeout(()=>{g.disabled=false},2500)}</script></body></html>`;
  return html(page);
}

export async function onRequestPost({ request, env, params }) {
  const d = await load(env, params.token); if (!d) return json({ error: "this board is private now" }, 404);
  let a = {}; try { a = await request.json(); } catch { return json({ error: "bad request" }, 400); }
  const msg = String(a.msg || "").replace(/\s+/g, " ").trim().slice(0, 140), name = String(a.name || "").replace(/\s+/g, " ").trim().slice(0, 30) || "a friend";
  const emoji = EMOJI.includes(a.emoji) ? a.emoji : "🔥";
  if (/https?:\/\/|www\./i.test(msg + name)) return json({ error: "no links in cheers please" }, 400);
  const ip = await sha256((request.headers.get("cf-connecting-ip") || "x") + params.token);
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM cheers WHERE user_id = ? AND ip = ? AND t > ?").bind(d.b.user_id, ip, Date.now() - 36e5).first();
  if (recent.n >= 3) return json({ error: "easy! 3 cheers an hour max" }, 429);
  const tot = await env.DB.prepare("SELECT COUNT(*) AS n FROM cheers WHERE user_id = ? AND seen = 0").bind(d.b.user_id).first();
  if (tot.n >= 50) return json({ error: "inbox full, try later" }, 429);
  const id = rand(8);
  await env.DB.prepare("INSERT INTO cheers (id,user_id,name,emoji,msg,t,seen,ip) VALUES (?,?,?,?,?,?,0,?)").bind(id, d.b.user_id, name, emoji, msg, Date.now(), ip).run();
  await notify(env, d.b.user_id, [{ id: "cheer_" + id, title: emoji + " " + name + " is cheering for you", body: msg || "sent you some energy", url: "/?you=friends" }]);
  return json({ ok: true });
}
