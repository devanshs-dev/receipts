// POST/GET /api/capture : log an application from anywhere.
//  - signed-in site / extension: cookie session
//  - bookmarklet, iOS/Android share, shortcuts: your private capture token (t=rc_...)
import { json, getUser, sameOrigin } from "../../lib/auth.js";
import { capture, userByCaptureToken } from "../../lib/capture.js";
import { aiFail } from "../../lib/limits.js";
const hits = new Map();
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type", "access-control-allow-methods": "POST, GET, OPTIONS" };
const limited = id => { const n = Date.now(), L = (hits.get(id) || []).filter(t => n - t < 36e5); if (L.length >= 60) return true; L.push(n); hits.set(id, L); if (hits.size > 3000) hits.clear(); return false; };
const page = (ok, big, small, back) => new Response(`<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>receipts.</title><body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#2338ff;color:#fff;font:16px system-ui;text-align:center;padding:20px"><div><div style="font-size:54px">${ok ? "🧾" : "😬"}</div><h2 style="margin:8px 0">${big}</h2><p style="opacity:.85;margin:0 0 16px">${small}</p><a href="${back}" style="background:#ffe23d;color:#1a1600;font-weight:800;padding:10px 18px;border-radius:99px;text-decoration:none">open receipts.</a></div>${ok ? "<script>setTimeout(()=>{try{window.close()}catch(e){}},2600)</script>" : ""}`, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer" } });
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function run(request, env, b, tokenPath) {
  let u = null;
  if (b.t || b.token) u = await userByCaptureToken(env, b.t || b.token);
  else if (sameOrigin(request)) u = await getUser(request, env);
  if (!u) return { st: 401, d: { error: "signin", reply: "sign in at receipts-28k.pages.dev (or check your capture link)." } };
  if (limited(u.id)) return { st: 429, d: { error: "rate_limited", reply: "that's a lot of captures in an hour. try again later." } };
  try { return { st: 200, d: await capture(env, u, b, tokenPath ? "capture link" : b.source || "extension") }; }
  catch (e) { const r = aiFail(e, json); return { st: r.status, d: await r.json() }; }
}
export const onRequestOptions = () => new Response(null, { status: 204, headers: CORS });
export async function onRequestPost({ request, env }) {
  let b = {}; try { b = JSON.parse(await request.text()); } catch { return json({ error: "bad_request" }, 400, CORS); }
  const { st, d } = await run(request, env, b, !!(b.t || b.token));
  return json(d, st, CORS);
}
export async function onRequestGet({ request, env }) {
  const q = new URL(request.url).searchParams, origin = new URL(request.url).origin;
  const b = { t: q.get("t") || "", url: q.get("url") || q.get("u") || "", title: q.get("title") || "", text: q.get("text") || "", source: q.get("src") || "capture link" };
  if (!b.url) { const m = (b.text + " " + b.title).match(/https:\/\/\S+/); if (m) b.url = m[0]; }
  if (!b.t) return page(false, "no capture key", "open receipts. → 👤 you → connect, and copy your capture link again.", origin);
  const { st, d } = await run(request, env, b, true);
  if (st !== 200) return page(false, "couldn't log it", esc(d.reply || d.error), origin);
  return page(true, d.dup ? "already on your board" : "logged ✓", esc(d.company + " · " + d.role) + (d.review ? "<br>(double-check the details in the app)" : ""), origin + "/?open=" + encodeURIComponent(d.id));
}
