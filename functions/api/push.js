import { json, getUser, sameOrigin } from "../../lib/auth.js";
import { vapid, ensurePush, notify, getPrefs } from "../../lib/push.js";
export async function onRequestGet({ request, env }) {
  const u = await getUser(request, env); if (!u) return json({ error: "signin" }, 401);
  const v = await vapid(env);
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM push_subs WHERE user_id = ?").bind(u.id).first();
  return json({ key: v.pub, devices: n.n, prefs: await getPrefs(env, u.id) });
}
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "origin" }, 403);
  const u = await getUser(request, env); if (!u) return json({ error: "signin" }, 401);
  await ensurePush(env);
  let b = {}; try { b = await request.json(); } catch {}
  const ep = String(b.endpoint || (b.sub && b.sub.endpoint) || "");
  if (b.action === "subscribe") {
    if (!/^https:\/\/[^\s]+$/.test(ep) || ep.length > 800) return json({ error: "bad subscription" }, 400);
    await env.DB.prepare("INSERT INTO push_subs (endpoint,user_id,created) VALUES (?,?,?) ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id").bind(ep, u.id, Date.now()).run();
    await env.DB.prepare("INSERT OR IGNORE INTO bg (user_id,last) VALUES (?,0)").bind(u.id).run();
  } else if (b.action === "unsubscribe") {
    await env.DB.prepare("DELETE FROM push_subs WHERE endpoint = ? AND user_id = ?").bind(ep, u.id).run();
  } else if (b.action === "prefs") {
    const p = {}; for (const k of ["replies", "deadlines", "digest"]) p[k] = !!(b.prefs && b.prefs[k]);
    await env.DB.prepare("INSERT INTO bg (user_id,prefs) VALUES (?,?) ON CONFLICT(user_id) DO UPDATE SET prefs=excluded.prefs").bind(u.id, JSON.stringify(p)).run();
  } else if (b.action === "test") {
    await notify(env, u.id, [{ id: "test_" + Date.now(), title: "receipts. 🧾 alerts are on", body: "this is how ana will ping you when a company replies.", url: "/" }]);
  }
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM push_subs WHERE user_id = ?").bind(u.id).first();
  return json({ ok: true, devices: n.n, prefs: await getPrefs(env, u.id) });
}
